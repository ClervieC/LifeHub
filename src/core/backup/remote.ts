/**
 * Sauvegardes sur le serveur : Supabase Storage, bucket privé « backups »,
 * un dossier par compte (<user_id>/2026-12-18T09-30-00Z.lifehub). Les règles RLS
 * (supabase/migrations/…_backups.sql) limitent chaque compte à son dossier.
 * Le serveur ne reçoit que des fichiers chiffrés : il voit leur date et leur taille, rien d'autre.
 */
import { activeSpace } from '../auth/space';
import { supabase } from '../auth/supabase';
import { backupFileName, dateFromFileName } from './format';

const BUCKET = 'backups';
/** Nombre de sauvegardes gardées sur le serveur. */
export const KEEP_REMOTE = 30;

export interface RemoteBackup {
  path: string;
  createdAt: string;
  size: number | null;
}

const folder = () => activeSpace().userId;

function storageError(error: { message: string }): Error {
  if (/bucket not found/i.test(error.message)) {
    return new Error(
      'Stockage des sauvegardes absent : applique la migration Supabase « backups ».',
    );
  }
  if (/fetch|network/i.test(error.message)) return new Error('Pas de connexion internet.');
  return new Error(error.message);
}

/** Sauvegardes du compte, de la plus récente à la plus ancienne. */
export async function listRemoteBackups(): Promise<RemoteBackup[]> {
  const { data, error } = await supabase()
    .storage.from(BUCKET)
    .list(folder(), { limit: 100, sortBy: { column: 'name', order: 'desc' } });
  if (error) throw storageError(error);
  return data
    .map((file) => {
      const createdAt = dateFromFileName(file.name);
      const size = (file.metadata as { size?: number } | null)?.size;
      return createdAt ? { path: `${folder()}/${file.name}`, createdAt, size: size ?? null } : null;
    })
    .filter((b): b is RemoteBackup => b !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function uploadBackup(
  bytes: Uint8Array<ArrayBuffer>,
  createdAt: string,
): Promise<void> {
  const { error } = await supabase()
    .storage.from(BUCKET)
    .upload(`${folder()}/${backupFileName(createdAt)}`, bytes, {
      contentType: 'application/octet-stream',
      upsert: false,
    });
  if (error) throw storageError(error);
}

export async function downloadBackup(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const { data, error } = await supabase().storage.from(BUCKET).download(path);
  if (error) throw storageError(error);
  return new Uint8Array(await data.arrayBuffer());
}

/** Supprime les plus anciennes au-delà de KEEP_REMOTE. */
export async function pruneRemoteBackups(): Promise<void> {
  const extra = (await listRemoteBackups()).slice(KEEP_REMOTE);
  if (extra.length === 0) return;
  const { error } = await supabase()
    .storage.from(BUCKET)
    .remove(extra.map((b) => b.path));
  if (error) throw storageError(error);
}
