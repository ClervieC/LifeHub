/**
 * Abonnement Web Push de cet appareil (voir CLAUDE.md, section Notifications).
 * - iPhone : seulement une fois l'appli ajoutée à l'écran d'accueil et ouverte depuis l'icône.
 * - En local (localhost) : pas de service worker, donc pas de push.
 */
import { scopedKey } from '../auth/space';
import { accessToken, authConfigured } from '../auth/supabase';
import { deleteDeviceKey, getDeviceKey } from './deviceKey';

export type PushState =
  | 'unavailable' // pas de clé VAPID ou pas de service worker (local)
  | 'unsupported' // navigateur sans Web Push
  | 'install' // iPhone : ajouter d'abord à l'écran d'accueil
  | 'denied' // bloquées dans les réglages
  | 'off'
  | 'on';

export const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export interface PushCredentials {
  deviceId: string;
  token: string;
}

/** Identifiants push du compte connecté. */
const storageKey = () => scopedKey('push');

export function readCredentials(): PushCredentials | null {
  try {
    const raw = localStorage.getItem(storageKey());
    const value = raw ? (JSON.parse(raw) as Partial<PushCredentials>) : null;
    return value?.deviceId && value.token ? { deviceId: value.deviceId, token: value.token } : null;
  } catch {
    return null;
  }
}

function writeCredentials(value: PushCredentials | null) {
  if (value) localStorage.setItem(storageKey(), JSON.stringify(value));
  else localStorage.removeItem(storageKey());
}

/** Clé VAPID (base64url) → octets attendus par pushManager.subscribe. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function isIOS(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  if (typeof window === 'undefined') return 'unavailable';
  if (isIOS(navigator.userAgent, navigator.maxTouchPoints ?? 0) && !isStandalone())
    return 'install';
  if (!('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (!VAPID_PUBLIC_KEY) return 'unavailable';
  const reg = await registration();
  if (!reg) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  const subscription = await reg.pushManager.getSubscription();
  return subscription && readCredentials() ? 'on' : 'off';
}

async function api<T>(path: string, body: unknown, token?: string): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Erreur ${response.status}`);
  return data;
}

/**
 * Active les notifications pour le compte connecté. À appeler depuis un tap
 * (iOS exige un geste pour la permission). Le serveur vérifie le compte avec le jeton Supabase.
 */
export async function enablePush(): Promise<void> {
  if (!authConfigured) throw new Error('Les notifications demandent un compte (Supabase).');
  const token = await accessToken();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications refusées.');
  const reg = await registration();
  if (!reg) throw new Error('Service worker indisponible.');

  await getDeviceKey(); // crée la clé avant le premier envoi
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }));

  const credentials = await api<PushCredentials>(
    '/api/push-register',
    { subscription: subscription.toJSON() },
    token,
  );
  writeCredentials(credentials);
}

export async function disablePush(): Promise<void> {
  const credentials = readCredentials();
  if (credentials) await api('/api/push-unregister', credentials).catch(() => undefined);
  const reg = await registration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
  writeCredentials(null);
  await deleteDeviceKey();
}

/** Remplace tous les créneaux programmés de cet appareil à partir de `from`. */
export async function uploadSchedule(
  from: string,
  digests: { day: string; slot: string; payload: string }[],
): Promise<{ stored: number }> {
  const credentials = readCredentials();
  if (!credentials) throw new Error('Notifications non activées.');
  return api('/api/push-schedule', { ...credentials, from, digests });
}

/** Envoie tout de suite une notification (chiffrée) sur cet appareil. */
export async function sendTestPush(payload: string): Promise<void> {
  const credentials = readCredentials();
  if (!credentials) throw new Error('Notifications non activées.');
  await api('/api/push-test', { ...credentials, payload });
}
