/**
 * Clé de chiffrement des notifications, propre à cet appareil.
 *
 * AES-GCM 256 non exportable, rangée dans IndexedDB pour que le service worker
 * (public/sw.js) puisse la relire et déchiffrer les notifications.
 * Le serveur ne reçoit que du chiffré.
 *
 * ⚠️ Les noms de base / store / clé sont dupliqués dans public/sw.js.
 */
import { decryptText, deleteKey, encryptText, getOrCreateKey } from '../crypto/keyStore';

const DB_NAME = 'lifehub-push';
const KEY_ID = 'notification-key';

/** Clé de l'appareil, créée au premier appel. */
export function getDeviceKey(): Promise<CryptoKey> {
  return getOrCreateKey(DB_NAME, KEY_ID);
}

/** Oublie la clé (à la désactivation : les anciens messages deviennent illisibles). */
export function deleteDeviceKey(): Promise<void> {
  return deleteKey(DB_NAME, KEY_ID);
}

/** Chiffre un objet JSON : base64(iv 12 octets | chiffré). */
export function encryptPayload(key: CryptoKey, payload: unknown): Promise<string> {
  return encryptText(key, JSON.stringify(payload));
}

/** Inverse de encryptPayload (même logique que dans public/sw.js). */
export async function decryptPayload<T>(key: CryptoKey, blob: string): Promise<T> {
  return JSON.parse(await decryptText(key, blob)) as T;
}
