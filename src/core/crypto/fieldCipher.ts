/**
 * Chiffrement des champs sensibles stockés dans SQLite (adresses, et plus tard santé, argent…).
 *
 * - « v1: » + base64(iv | chiffré) : clé AES-GCM de l'appareil (avant la phrase de passe).
 * - « v2: » + base64(iv | chiffré) : clé maître du compte (src/core/crypto/masterKey.ts),
 *   la seule qui voyage dans les sauvegardes. Dès qu'elle existe, tout s'écrit en v2 et
 *   les valeurs v1 sont rechiffrées (src/core/backup/fields.ts). v1 reste lisible.
 */
import { activeSpace } from '../auth/space';
import { decryptText, encryptText, getOrCreateKey } from './keyStore';
import { loadMaster, onMasterChange } from './masterStore';

const V1 = 'v1:';
const V2 = 'v2:';

export interface FieldCipher {
  encrypt(plain: string): Promise<string>;
  decrypt(stored: string): Promise<string>;
}

/** `device` : clé v1 ; `master` : clé v2, utilisée pour chiffrer dès qu'elle est là. */
export function createFieldCipher(
  device: CryptoKey | null,
  master?: CryptoKey | null,
): FieldCipher {
  return {
    encrypt: async (plain) => {
      if (master) return V2 + (await encryptText(master, plain));
      if (device) return V1 + (await encryptText(device, plain));
      throw new Error('Aucune clé de chiffrement');
    },
    decrypt: async (stored) => {
      if (stored.startsWith(V2) && master) return decryptText(master, stored.slice(V2.length));
      if (stored.startsWith(V1) && device) return decryptText(device, stored.slice(V1.length));
      if (stored.startsWith(V2)) throw new Error('Clé maître absente : restaure ta sauvegarde.');
      throw new Error('Format chiffré inconnu');
    },
  };
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(V1) || value.startsWith(V2);
}

export function isDeviceEncrypted(value: string): boolean {
  return value.startsWith(V1);
}

const ciphers = new Map<string, Promise<FieldCipher>>();
onMasterChange(() => ciphers.clear());

/** Chiffreur des données du compte connecté (clé de l'appareil + clé maître si créée). */
export function getFieldCipher(): Promise<FieldCipher> {
  const keyId = activeSpace().cipherKeyId;
  let cipher = ciphers.get(keyId);
  if (!cipher) {
    cipher = Promise.all([getOrCreateKey('lifehub-keys', keyId), loadMaster()]).then(
      ([device, master]) => createFieldCipher(device, master?.key),
    );
    cipher.catch(() => ciphers.delete(keyId));
    ciphers.set(keyId, cipher);
  }
  return cipher;
}
