/**
 * Clé maître du compte : chiffre les champs sensibles (format « v2: ») et les sauvegardes.
 *
 * - 256 bits aléatoires, jamais stockés en clair : sur l'appareil, c'est une CryptoKey
 *   AES-GCM NON exportable dans IndexedDB.
 * - Pour pouvoir la retrouver ailleurs, elle est « enveloppée » (chiffrée) deux fois :
 *   par une clé dérivée de la phrase de passe (Argon2id, lent exprès : résiste au brute force)
 *   et par une clé dérivée du code de récupération (HKDF : le code est déjà aléatoire,
 *   ~125 bits, inutile de le ralentir).
 * - Ce trousseau (enveloppes + sels + paramètres) ne révèle rien : il est copié en clair
 *   dans l'en-tête de chaque sauvegarde, pour restaurer avec la seule phrase de passe.
 * - Changer de phrase de passe ré-enveloppe la même clé : rien à rechiffrer.
 */
import { argon2id } from 'hash-wasm';

import { concatBytes, fromBase64, randomBytes, toBase64 } from './bytes';

export interface KdfParams {
  name: 'argon2id';
  /** Mémoire en Kio (65 536 = 64 Mo). */
  memoryKiB: number;
  iterations: number;
  parallelism: number;
}

export const DEFAULT_KDF: KdfParams = {
  name: 'argon2id',
  memoryKiB: 65536,
  iterations: 3,
  parallelism: 1,
};

export interface Keyring {
  version: 1;
  /** Identifiant public de la clé maître (savoir si une sauvegarde utilise la clé locale). */
  keyId: string;
  kdf: KdfParams & { salt: string };
  /** base64(iv | clé maître chiffrée par la phrase de passe). */
  passphrase: string;
  recovery: { salt: string; wrapped: string };
}

export class WrongSecretError extends Error {
  constructor() {
    super('Phrase de passe ou code de récupération incorrect.');
    this.name = 'WrongSecretError';
  }
}

export const MIN_PASSPHRASE_LENGTH = 8;
export const GOOD_PASSPHRASE_LENGTH = 12;

/** Espaces de début / fin retirés, Unicode normalisé (é saisi de deux façons = même phrase). */
export function normalizePassphrase(passphrase: string): string {
  return passphrase.trim().normalize('NFKC');
}

// --- Code de récupération : « LH-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX » (base32 de Crockford) ---

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 25; // 125 bits

function newRecoveryCode(): string {
  const bytes = randomBytes(16);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < CODE_LENGTH) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

export function formatRecoveryCode(code: string): string {
  return `LH-${code.match(/.{1,5}/g)!.join('-')}`;
}

/** Code tel que saisi (minuscules, tirets, O/I/L confondus) → forme canonique, ou null. */
export function parseRecoveryCode(input: string): string | null {
  const cleaned = input
    .toUpperCase()
    .replace(/^\s*LH(?=[\s-])/, '')
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (cleaned.length !== CODE_LENGTH) return null;
  return [...cleaned].every((c) => ALPHABET.includes(c)) ? cleaned : null;
}

// --- Enveloppes ---

const KEY_BYTES = 32;

async function aesKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function passphraseKek(passphrase: string, kdf: Keyring['kdf']): Promise<CryptoKey> {
  const hash = await argon2id({
    password: normalizePassphrase(passphrase),
    salt: fromBase64(kdf.salt),
    memorySize: kdf.memoryKiB,
    iterations: kdf.iterations,
    parallelism: kdf.parallelism,
    hashLength: KEY_BYTES,
    outputType: 'binary',
  });
  return aesKey(new Uint8Array(hash));
}

async function recoveryKek(code: string, salt: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(code),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: fromBase64(salt),
      info: new TextEncoder().encode('lifehub-recovery-v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** L'identifiant de clé est lié à l'enveloppe (données additionnelles authentifiées). */
async function wrap(kek: CryptoKey, raw: Uint8Array<ArrayBuffer>, keyId: string): Promise<string> {
  const iv = randomBytes(12);
  const additionalData = new TextEncoder().encode(keyId);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, kek, raw);
  return toBase64(concatBytes(iv, new Uint8Array(sealed)));
}

async function unwrap(
  kek: CryptoKey,
  wrapped: string,
  keyId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = fromBase64(wrapped);
  try {
    const raw = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: new TextEncoder().encode(keyId) },
      kek,
      bytes.slice(12),
    );
    return new Uint8Array(raw);
  } catch {
    throw new WrongSecretError();
  }
}

async function passphraseEnvelope(
  raw: Uint8Array<ArrayBuffer>,
  keyId: string,
  passphrase: string,
  params: KdfParams,
): Promise<Pick<Keyring, 'kdf' | 'passphrase'>> {
  const kdf = { ...params, salt: toBase64(randomBytes(16)) };
  return { kdf, passphrase: await wrap(await passphraseKek(passphrase, kdf), raw, keyId) };
}

export interface NewKeyring {
  keyring: Keyring;
  /** Clé maître, non exportable. */
  key: CryptoKey;
  /** Code de récupération formaté, à afficher UNE fois. */
  recoveryCode: string;
}

export async function createKeyring(
  passphrase: string,
  params: KdfParams = DEFAULT_KDF,
): Promise<NewKeyring> {
  if (normalizePassphrase(passphrase).length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`La phrase de passe doit faire au moins ${MIN_PASSPHRASE_LENGTH} caractères.`);
  }
  const raw = randomBytes(KEY_BYTES);
  const keyId = toBase64(randomBytes(9)).replace(/[+/]/g, '_');
  const code = newRecoveryCode();
  const recoverySalt = toBase64(randomBytes(16));
  const keyring: Keyring = {
    version: 1,
    keyId,
    ...(await passphraseEnvelope(raw, keyId, passphrase, params)),
    recovery: {
      salt: recoverySalt,
      wrapped: await wrap(await recoveryKek(code, recoverySalt), raw, keyId),
    },
  };
  const key = await aesKey(raw);
  raw.fill(0);
  return { keyring, key, recoveryCode: formatRecoveryCode(code) };
}

/** Clé maître en clair, le temps d'une opération : à effacer (fill(0)) aussitôt. */
async function unwrapRaw(keyring: Keyring, secret: string): Promise<Uint8Array<ArrayBuffer>> {
  const code = parseRecoveryCode(secret);
  if (code) {
    try {
      return await unwrap(
        await recoveryKek(code, keyring.recovery.salt),
        keyring.recovery.wrapped,
        keyring.keyId,
      );
    } catch {
      // Pas le code : peut-être une phrase de passe qui lui ressemble.
    }
  }
  return unwrap(await passphraseKek(secret, keyring.kdf), keyring.passphrase, keyring.keyId);
}

/** Phrase de passe OU code de récupération → clé maître (non exportable). */
export async function unlockKeyring(keyring: Keyring, secret: string): Promise<CryptoKey> {
  const raw = await unwrapRaw(keyring, secret);
  try {
    return await aesKey(raw);
  } finally {
    raw.fill(0);
  }
}

/**
 * Nouvelle phrase de passe : il faut l'ancienne (ou le code) pour ré-envelopper la clé.
 * Le code de récupération ne change pas.
 */
export async function changePassphrase(
  keyring: Keyring,
  current: string,
  next: string,
  params: KdfParams = DEFAULT_KDF,
): Promise<Keyring> {
  if (normalizePassphrase(next).length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`La phrase de passe doit faire au moins ${MIN_PASSPHRASE_LENGTH} caractères.`);
  }
  const raw = await unwrapRaw(keyring, current);
  try {
    return { ...keyring, ...(await passphraseEnvelope(raw, keyring.keyId, next, params)) };
  } finally {
    raw.fill(0);
  }
}

/** Vérifie la forme d'un trousseau lu dans un fichier (en-tête de sauvegarde). */
export function isKeyring(value: unknown): value is Keyring {
  const k = value as Keyring | null;
  return (
    !!k &&
    k.version === 1 &&
    typeof k.keyId === 'string' &&
    typeof k.passphrase === 'string' &&
    k.kdf?.name === 'argon2id' &&
    typeof k.kdf.salt === 'string' &&
    [k.kdf.memoryKiB, k.kdf.iterations, k.kdf.parallelism].every(Number.isInteger) &&
    typeof k.recovery?.salt === 'string' &&
    typeof k.recovery.wrapped === 'string'
  );
}
