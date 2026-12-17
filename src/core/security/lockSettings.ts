import { scopedKey } from '../auth/space';

export interface LockSettings {
  enabled: boolean;
  /** Délai en arrière-plan avant reverrouillage, en ms. 0 = immédiat. */
  delayMs: number;
  /** Identifiant de la passkey WebAuthn créée à l'activation du verrou. */
  credentialId: string | null;
  /** Identifiant utilisateur WebAuthn, stable pour remplacer la passkey au lieu d'en créer une autre. */
  userId: string | null;
}

export const LOCK_DELAY_OPTIONS = [
  { label: 'Immédiat', value: 0 },
  { label: '1 min', value: 60_000 },
  { label: '5 min', value: 5 * 60_000 },
  { label: '15 min', value: 15 * 60_000 },
] as const;

export const DEFAULT_LOCK_SETTINGS: LockSettings = {
  enabled: false,
  delayMs: 60_000,
  credentialId: null,
  userId: null,
};

/** Réglages du verrou, propres au compte connecté. */
const storageKey = () => scopedKey('lock');

/** Lecture synchrone : on doit savoir avant le premier rendu s'il faut masquer l'appli. */
export function readLockSettings(): LockSettings {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey());
    if (!raw) return DEFAULT_LOCK_SETTINGS;
    return parseLockSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_LOCK_SETTINGS;
  }
}

export function writeLockSettings(settings: LockSettings): void {
  globalThis.localStorage?.setItem(storageKey(), JSON.stringify(settings));
}

/** Valide un objet lu depuis le stockage ; toute valeur invalide retombe sur le défaut. */
export function parseLockSettings(value: unknown): LockSettings {
  if (typeof value !== 'object' || value === null) return DEFAULT_LOCK_SETTINGS;
  const v = value as Record<string, unknown>;
  const credentialId = typeof v.credentialId === 'string' ? v.credentialId : null;
  const delay = typeof v.delayMs === 'number' && v.delayMs >= 0 ? v.delayMs : null;
  return {
    // Sans passkey, le verrou ne peut pas être actif.
    enabled: v.enabled === true && credentialId !== null,
    delayMs: delay ?? DEFAULT_LOCK_SETTINGS.delayMs,
    credentialId,
    userId: typeof v.userId === 'string' ? v.userId : null,
  };
}

/** Vrai si le temps passé en arrière-plan dépasse le délai configuré. */
export function shouldRelock(
  settings: LockSettings,
  backgroundedAt: number | null,
  now: number,
): boolean {
  if (!settings.enabled || backgroundedAt === null) return false;
  return now - backgroundedAt >= settings.delayMs;
}
