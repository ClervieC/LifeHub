/**
 * Chiffrement des champs sensibles stockés dans SQLite (adresses, et plus tard santé, argent…).
 *
 * Format : « v1: » + base64(iv | chiffré). Le préfixe de version permettra à l'étape 6
 * (clé maître dérivée d'une phrase de passe) de rechiffrer les anciennes valeurs.
 * En attendant, la clé est une clé AES-GCM de l'appareil, non exportable, dans IndexedDB.
 */
import { activeSpace } from '../auth/space';
import { decryptText, encryptText, getOrCreateKey } from './keyStore';

const PREFIX = 'v1:';

export interface FieldCipher {
  encrypt(plain: string): Promise<string>;
  decrypt(stored: string): Promise<string>;
}

export function createFieldCipher(key: CryptoKey): FieldCipher {
  return {
    encrypt: async (plain) => PREFIX + (await encryptText(key, plain)),
    decrypt: async (stored) => {
      if (!stored.startsWith(PREFIX)) throw new Error('Format chiffré inconnu');
      return decryptText(key, stored.slice(PREFIX.length));
    },
  };
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX);
}

const ciphers = new Map<string, Promise<FieldCipher>>();

/** Chiffreur des données du compte connecté (une clé par compte sur cet appareil). */
export function getFieldCipher(): Promise<FieldCipher> {
  const keyId = activeSpace().cipherKeyId;
  let cipher = ciphers.get(keyId);
  if (!cipher) {
    cipher = getOrCreateKey('lifehub-keys', keyId).then(createFieldCipher);
    ciphers.set(keyId, cipher);
  }
  return cipher;
}
