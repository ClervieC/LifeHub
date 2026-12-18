/**
 * Clé maître du compte actif sur cet appareil : CryptoKey non exportable + trousseau,
 * rangés ensemble dans IndexedDB (« lifehub-keys », à côté de la clé de l'appareil).
 */
import { activeSpace } from '../auth/space';
import { readValue, writeValue } from './keyStore';
import type { Keyring } from './masterKey';

const DB = 'lifehub-keys';

export interface StoredMaster {
  key: CryptoKey;
  keyring: Keyring;
}

function masterId(): string {
  return `master-${activeSpace().cipherKeyId}`;
}

const listeners = new Set<() => void>();

/** Prévenu quand la clé maître change (création, restauration, nouvelle phrase). */
export function onMasterChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadMaster(): Promise<StoredMaster | null> {
  return (await readValue<StoredMaster>(DB, masterId())) ?? null;
}

export async function saveMaster(master: StoredMaster): Promise<void> {
  await writeValue(DB, masterId(), master);
  for (const listener of listeners) listener();
}
