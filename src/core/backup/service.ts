/**
 * Opérations de sauvegarde du compte actif (appelées par l'écran Sauvegarde, le bandeau
 * d'Aujourd'hui et la sauvegarde automatique).
 */
import { scopedKey } from '../auth/space';
import { authConfigured } from '../auth/supabase';
import { getFieldCipher } from '../crypto/fieldCipher';
import { changePassphrase, createKeyring, unlockKeyring } from '../crypto/masterKey';
import { loadMaster, saveMaster } from '../crypto/masterStore';
import { getAppVersion } from '../utils/appInfo';
import { decryptSnapshotFields, reencryptDeviceFields, type EncryptedField } from './fields';
import { decodeBackup, encodeBackup, readBackupHeader, type BackupHeader } from './format';
import { pruneRemoteBackups, uploadBackup } from './remote';
import { exportSnapshot, restoreSnapshot, type SqlRunner } from './snapshot';

export { authConfigured as remoteBackupAvailable };

// --- État (localStorage du compte) ---

export interface BackupState {
  lastAt: string | null;
  lastError: string | null;
  lastAttemptAt: string | null;
}

const EMPTY_STATE: BackupState = { lastAt: null, lastError: null, lastAttemptAt: null };

export function readBackupState(): BackupState {
  try {
    const value = JSON.parse(localStorage.getItem(scopedKey('backup')) ?? 'null') as BackupState;
    return value ? { ...EMPTY_STATE, ...value } : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

function writeBackupState(patch: Partial<BackupState>): void {
  localStorage.setItem(scopedKey('backup'), JSON.stringify({ ...readBackupState(), ...patch }));
}

// --- Clé maître ---

export async function hasMasterKey(): Promise<boolean> {
  return (await loadMaster()) !== null;
}

/**
 * Crée la clé maître, puis rechiffre avec elle les champs encore chiffrés par la clé de
 * l'appareil. Renvoie le code de récupération (à montrer une seule fois).
 */
export async function setupPassphrase(
  sqlite: SqlRunner,
  fields: readonly EncryptedField[],
  passphrase: string,
): Promise<string> {
  if (await loadMaster()) throw new Error('La phrase de passe existe déjà.');
  const { keyring, key, recoveryCode } = await createKeyring(passphrase);
  await saveMaster({ key, keyring });
  await reencryptDeviceFields(sqlite, fields, await getFieldCipher());
  return recoveryCode;
}

/** `current` : l'ancienne phrase de passe ou le code de récupération. */
export async function changeMasterPassphrase(current: string, next: string): Promise<void> {
  const master = await loadMaster();
  if (!master) throw new Error('Aucune phrase de passe à changer.');
  await saveMaster({
    key: master.key,
    keyring: await changePassphrase(master.keyring, current, next),
  });
}

// --- Sauvegarde ---

export async function buildBackupFile(
  sqlite: SqlRunner,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; createdAt: string }> {
  const master = await loadMaster();
  if (!master) throw new Error('Crée d’abord ta phrase de passe.');
  const createdAt = new Date().toISOString();
  const bytes = await encodeBackup(await exportSnapshot(sqlite), master.key, {
    app: getAppVersion(),
    createdAt,
    keyring: master.keyring,
  });
  return { bytes, createdAt };
}

/** Sauvegarde sur le serveur ; l'issue est mémorisée (affichée dans Réglages › Sauvegarde). */
export async function backupNow(sqlite: SqlRunner): Promise<string> {
  writeBackupState({ lastAttemptAt: new Date().toISOString() });
  try {
    const { bytes, createdAt } = await buildBackupFile(sqlite);
    await uploadBackup(bytes, createdAt);
    writeBackupState({ lastAt: createdAt, lastError: null });
    await pruneRemoteBackups().catch(() => undefined);
    return createdAt;
  } catch (error) {
    writeBackupState({ lastError: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

/** Export JSON NON chiffré, champs sensibles en clair. */
export async function buildPlainExport(
  sqlite: SqlRunner,
  fields: readonly EncryptedField[],
): Promise<string> {
  const snapshot = await decryptSnapshotFields(
    await exportSnapshot(sqlite),
    fields,
    await getFieldCipher(),
  );
  return JSON.stringify(
    {
      lifehub: 'export-en-clair',
      app: getAppVersion(),
      createdAt: new Date().toISOString(),
      ...snapshot,
    },
    null,
    2,
  );
}

// --- Restauration ---

export interface PreparedRestore {
  header: BackupHeader;
  bytes: Uint8Array<ArrayBuffer>;
  /** Faux si la sauvegarde utilise la clé maître déjà présente sur cet appareil. */
  needsSecret: boolean;
}

export async function prepareRestore(bytes: Uint8Array<ArrayBuffer>): Promise<PreparedRestore> {
  const header = readBackupHeader(bytes);
  const local = await loadMaster();
  return { header, bytes, needsSecret: local?.keyring.keyId !== header.keyring.keyId };
}

/**
 * Remplace toutes les données par la sauvegarde. Sur un nouvel appareil (ou une sauvegarde
 * faite avec une autre clé), la clé maître de la sauvegarde devient celle de l'appareil.
 * Recharger l'appli ensuite.
 */
export async function restoreBackup(
  sqlite: SqlRunner,
  prepared: PreparedRestore,
  secret?: string,
): Promise<void> {
  const local = await loadMaster();
  let key: CryptoKey;
  if (!prepared.needsSecret && local) key = local.key;
  else if (secret) key = await unlockKeyring(prepared.header.keyring, secret);
  else throw new Error('Saisis ta phrase de passe ou ton code de récupération.');

  const snapshot = await decodeBackup(prepared.bytes, key);
  await restoreSnapshot(sqlite, snapshot);
  if (prepared.needsSecret) await saveMaster({ key, keyring: prepared.header.keyring });
}

// --- Rappel « crée ta phrase de passe » (bandeau d'Aujourd'hui) ---

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export function isPassphraseReminderSnoozed(): boolean {
  const until = Number(localStorage.getItem(scopedKey('backup.snoozedUntil')) ?? 0);
  return Date.now() < until;
}

export function snoozePassphraseReminder(): void {
  localStorage.setItem(scopedKey('backup.snoozedUntil'), String(Date.now() + SNOOZE_MS));
}

// --- Affichage ---

export function backupDateLabel(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function backupDayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
}

export function sizeLabel(bytes: number | null): string | undefined {
  if (bytes === null) return undefined;
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}
