/**
 * Clé de chiffrement des notifications, propre à cet appareil.
 *
 * AES-GCM 256 générée par le navigateur, NON exportable, rangée dans IndexedDB
 * pour que le service worker (public/sw.js) puisse la relire et déchiffrer les
 * notifications. Le serveur ne reçoit que du chiffré.
 *
 * ⚠️ Les noms de base / store / clé sont dupliqués dans public/sw.js.
 */
const DB_NAME = 'lifehub-push';
const STORE = 'keys';
const KEY_ID = 'notification-key';

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Clé de l'appareil, créée au premier appel. */
export async function getDeviceKey(): Promise<CryptoKey> {
  const db = await openStore();
  try {
    const existing = await run<CryptoKey | undefined>(db, 'readonly', (s) => s.get(KEY_ID));
    if (existing) return existing;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    await run(db, 'readwrite', (s) => s.put(key, KEY_ID));
    return key;
  } finally {
    db.close();
  }
}

/** Oublie la clé (à la désactivation : les anciens messages deviennent illisibles). */
export async function deleteDeviceKey(): Promise<void> {
  const db = await openStore();
  try {
    await run(db, 'readwrite', (s) => s.delete(KEY_ID));
  } finally {
    db.close();
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Chiffre un objet JSON : base64(iv 12 octets | chiffré). */
export async function encryptPayload(key: CryptoKey, payload: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv);
  out.set(cipher, iv.length);
  return toBase64(out);
}

/** Inverse de encryptPayload (même logique que dans public/sw.js). */
export async function decryptPayload<T>(key: CryptoKey, blob: string): Promise<T> {
  const bytes = Uint8Array.from(atob(blob), (c) => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
