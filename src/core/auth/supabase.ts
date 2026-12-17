/**
 * Client Supabase côté appli : sert UNIQUEMENT à l'authentification (Google, code par mail)
 * et à prouver son identité aux fonctions Vercel. Aucune donnée perso n'y est envoyée :
 * les données restent dans la base locale du compte.
 */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

// Accès littéral obligatoire : Expo remplace process.env.EXPO_PUBLIC_* au build.
const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Faux si l'appli est construite sans Supabase (dev local) : mode local sans compte. */
export const authConfigured = URL.length > 0 && PUBLISHABLE_KEY.length > 0;

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!authConfigured) throw new Error('Connexion indisponible : Supabase n’est pas configuré.');
  client ??= createClient(URL, PUBLISHABLE_KEY, {
    auth: {
      // PKCE : le retour de Google arrive avec un ?code= échangé par le client.
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'lifehub.auth',
    },
  });
  return client;
}

export interface Account {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
}

/** Compte « mode local » quand Supabase n'est pas configuré (développement). */
export const LOCAL_ACCOUNT: Account = { id: 'local', email: null, name: null, avatarUrl: null };

export function accountFromUser(user: User): Account {
  const meta = user.user_metadata as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    id: user.id,
    email: user.email ?? null,
    name: text(meta.full_name) ?? text(meta.name),
    avatarUrl: text(meta.avatar_url) ?? text(meta.picture),
  };
}

/** Jeton d'accès courant (rafraîchi si besoin), pour appeler les fonctions Vercel. */
export async function accessToken(): Promise<string> {
  const { data, error } = await supabase().auth.getSession();
  if (error || !data.session) throw new Error('Session expirée : reconnecte-toi.');
  return data.session.access_token;
}

/** Message d'erreur lisible pour les erreurs d'authentification. */
export function authErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/token has expired|invalid/i.test(message)) return 'Code incorrect ou expiré.';
  if (/rate limit|security purposes/i.test(message)) {
    return 'Trop de demandes : attends une minute avant de redemander un code.';
  }
  if (/fetch|network/i.test(message)) return 'Pas de connexion internet.';
  return message;
}
