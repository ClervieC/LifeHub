/**
 * Espace local d'un compte : chaque compte connecté sur cet appareil a sa propre base SQLite,
 * sa propre clé de chiffrement et ses propres réglages (verrou, notifications).
 * Rien n'est partagé entre comptes.
 *
 * Données d'avant les comptes : le PREMIER compte qui se connecte sur l'appareil reprend
 * la base « lifehub.db », la clé « data-key » et les réglages « lifehub.* » existants.
 */

export interface AccountSpace {
  userId: string;
  /** Fichier SQLite (OPFS). */
  dbName: string;
  /** Clé de chiffrement des champs sensibles (IndexedDB « lifehub-keys »). */
  cipherKeyId: string;
  /** Préfixe des réglages en localStorage (« lifehub » → « lifehub.lock »). */
  storagePrefix: string;
}

const SPACES_KEY = 'lifehub.spaces';

export const LEGACY_SPACE = {
  dbName: 'lifehub.db',
  cipherKeyId: 'data-key',
  storagePrefix: 'lifehub',
} as const;

type SpaceStorage = Pick<Storage, 'getItem' | 'setItem'>;

function readSpaces(storage: SpaceStorage): Record<string, AccountSpace> {
  try {
    const value = JSON.parse(storage.getItem(SPACES_KEY) ?? '{}') as unknown;
    return value && typeof value === 'object' ? (value as Record<string, AccountSpace>) : {};
  } catch {
    return {};
  }
}

/** Espace du compte, créé à sa première connexion sur l'appareil. */
export function spaceFor(userId: string, storage: SpaceStorage = localStorage): AccountSpace {
  const spaces = readSpaces(storage);
  const existing = spaces[userId];
  if (existing) return existing;

  const legacyTaken = Object.values(spaces).some((s) => s.dbName === LEGACY_SPACE.dbName);
  // Identifiant sûr pour un nom de fichier / de clé.
  const safe = userId.replace(/[^A-Za-z0-9-]/g, '').slice(0, 36) || 'compte';
  const space: AccountSpace = legacyTaken
    ? {
        userId,
        dbName: `lifehub-${safe}.db`,
        cipherKeyId: `data-key-${safe}`,
        storagePrefix: `lifehub.${safe}`,
      }
    : { userId, ...LEGACY_SPACE };
  storage.setItem(SPACES_KEY, JSON.stringify({ ...spaces, [userId]: space }));
  return space;
}

let active: AccountSpace | null = null;

/** Appelé par AuthProvider avant d'afficher l'appli du compte. */
export function activateSpace(space: AccountSpace | null): void {
  active = space;
}

export function activeSpace(): AccountSpace {
  if (!active) throw new Error('Aucun compte connecté.');
  return active;
}

/** Clé localStorage propre au compte actif (« lock » → « lifehub.lock »). */
export function scopedKey(name: string): string {
  return `${activeSpace().storagePrefix}.${name}`;
}
