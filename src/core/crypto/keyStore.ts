/**
 * Clés AES-GCM 256 générées par le navigateur, NON exportables, rangées dans IndexedDB.
 * Une CryptoKey non exportable peut être stockée et réutilisée, mais jamais lue en clair :
 * même un script qui lirait IndexedDB ne récupère pas la clé.
 */
import { fromBase64, toBase64 } from './bytes';

const STORE = 'keys';

function openStore(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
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

/** Clé `keyId` de la base `dbName`, créée au premier appel. */
export async function getOrCreateKey(dbName: string, keyId: string): Promise<CryptoKey> {
  const db = await openStore(dbName);
  try {
    const existing = await run<CryptoKey | undefined>(db, 'readonly', (s) => s.get(keyId));
    if (existing) return existing;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    await run(db, 'readwrite', (s) => s.put(key, keyId));
    return key;
  } finally {
    db.close();
  }
}

/** Valeur quelconque (clonable : CryptoKey, objets…) rangée à côté des clés. */
export async function readValue<T>(dbName: string, id: string): Promise<T | undefined> {
  const db = await openStore(dbName);
  try {
    return await run<T | undefined>(db, 'readonly', (s) => s.get(id));
  } finally {
    db.close();
  }
}

export async function writeValue(dbName: string, id: string, value: unknown): Promise<void> {
  const db = await openStore(dbName);
  try {
    await run(db, 'readwrite', (s) => s.put(value, id));
  } finally {
    db.close();
  }
}

export async function deleteKey(dbName: string, keyId: string): Promise<void> {
  const db = await openStore(dbName);
  try {
    await run(db, 'readwrite', (s) => s.delete(keyId));
  } finally {
    db.close();
  }
}

/** Chiffre du texte : base64(iv 12 octets | chiffré + tag). */
export async function encryptText(key: CryptoKey, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(plain);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv);
  out.set(cipher, iv.length);
  return toBase64(out);
}

export async function decryptText(key: CryptoKey, blob: string): Promise<string> {
  const bytes = fromBase64(blob);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  );
  return new TextDecoder().decode(plain);
}
