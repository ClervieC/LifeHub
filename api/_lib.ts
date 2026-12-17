/**
 * Outils partagés des fonctions Vercel (fichier préfixé « _ » : pas une route).
 *
 * Le serveur ne voit jamais le contenu des rappels : il stocke des blobs chiffrés
 * par l'appareil et les relaie via Web Push au bon créneau.
 * Aucun log ne contient de donnée perso (ni blob, ni endpoint).
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import webpush from 'web-push';

export const SLOTS = ['morning', 'afternoon'] as const;
export type Slot = (typeof SLOTS)[number];

export const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Taille max d'un blob chiffré (la charge utile Web Push est limitée à ~4 Ko). */
export const MAX_PAYLOAD = 3000;
/** Nombre max de créneaux envoyés en une fois (14 jours × 2 créneaux, avec de la marge). */
export const MAX_DIGESTS = 64;

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new HttpError(500, `Variable ${name} manquante`);
  return value;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** Enveloppe une fonction : erreurs → JSON, sans détail interne. */
export function handler(fn: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await fn(request);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error('Erreur interne', error instanceof Error ? error.name : 'inconnue');
      return json({ error: 'Erreur interne' }, 500);
    }
  };
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => null)) as unknown;
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Corps JSON attendu');
  return body as Record<string, unknown>;
}

let client: SupabaseClient | null = null;

/** Client Supabase avec la clé secrète (contourne RLS : tables sans politique). */
export function supabase(): SupabaseClient {
  client ??= createClient(env('SUPABASE_URL'), env('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Comparaison à temps constant (via hash, pour gérer les longueurs différentes). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return sha256(token).toString('hex');
}

/** Compte Supabase de l'appelant (en-tête « Authorization: Bearer <jeton d'accès> »). */
export async function authenticateUser(request: Request): Promise<string> {
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Connexion requise');
  const { data, error } = await supabase().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Session invalide : reconnecte-toi.');
  return data.user.id;
}

/** Vérifie { deviceId, token } envoyé par l'appareil. */
export async function authenticateDevice(body: Record<string, unknown>): Promise<string> {
  const { deviceId, token } = body;
  if (typeof deviceId !== 'string' || typeof token !== 'string') {
    throw new HttpError(401, 'Appareil non reconnu');
  }
  const { data, error } = await supabase()
    .from('push_devices')
    .select('id, token_hash')
    .eq('id', deviceId)
    .maybeSingle();
  if (error) throw error;
  if (!data || !safeEqual(data.token_hash as string, hashToken(token))) {
    throw new HttpError(401, 'Appareil non reconnu');
  }
  return deviceId;
}

export interface StoredSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export function parseSubscription(value: unknown): StoredSubscription {
  const sub = value as Partial<StoredSubscription> | null;
  if (
    !sub ||
    typeof sub.endpoint !== 'string' ||
    !sub.endpoint.startsWith('https://') ||
    typeof sub.keys?.p256dh !== 'string' ||
    typeof sub.keys.auth !== 'string'
  ) {
    throw new HttpError(400, 'Abonnement push invalide');
  }
  return { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
}

let vapidReady = false;

/** Envoie un blob chiffré. Retourne 'gone' si l'abonnement n'existe plus. */
export async function sendPush(
  subscription: StoredSubscription,
  payload: string,
): Promise<'sent' | 'gone'> {
  if (!vapidReady) {
    webpush.setVapidDetails(
      env('VAPID_SUBJECT'),
      env('EXPO_PUBLIC_VAPID_PUBLIC_KEY'),
      env('VAPID_PRIVATE_KEY'),
    );
    vapidReady = true;
  }
  try {
    await webpush.sendNotification(subscription, JSON.stringify({ payload }), {
      TTL: 6 * 60 * 60,
      urgency: 'normal',
    });
    return 'sent';
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return 'gone';
    throw error;
  }
}

export function validPayload(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_PAYLOAD;
}
