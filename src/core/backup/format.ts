/**
 * Fichier de sauvegarde « .lifehub » (le même sur le serveur et en export local) :
 *
 *   « LIFEHUB1 » | longueur de l'en-tête (4 octets) | en-tête JSON | iv (12) | contenu chiffré
 *
 * - En-tête EN CLAIR : version, date, schéma, trousseau (clé maître enveloppée par la phrase
 *   de passe et par le code de récupération). Il suffit pour restaurer sur un nouvel appareil
 *   et ne révèle rien. Il est authentifié (données additionnelles AES-GCM) : le modifier
 *   rend le fichier illisible.
 * - Contenu : instantané JSON compressé (gzip), chiffré en AES-GCM avec la clé maître.
 */
import { concatBytes, randomBytes } from '../crypto/bytes';
import { isKeyring, type Keyring } from '../crypto/masterKey';
import { isSnapshot, type Snapshot } from './snapshot';

export const BACKUP_FORMAT = 1;
export const BACKUP_EXTENSION = '.lifehub';
const MAGIC = new TextEncoder().encode('LIFEHUB1');

export interface BackupHeader {
  format: number;
  /** Version de l'appli qui a fait la sauvegarde. */
  app: string;
  createdAt: string;
  schema: number;
  keyring: Keyring;
}

export class BackupFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFileError';
  }
}

async function transform(bytes: Uint8Array<ArrayBuffer>, stream: GenericTransformStream) {
  const piped = new Blob([bytes]).stream().pipeThrough(stream as TransformStream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

const gzip = (bytes: Uint8Array<ArrayBuffer>) => transform(bytes, new CompressionStream('gzip'));
const gunzip = (bytes: Uint8Array<ArrayBuffer>) =>
  transform(bytes, new DecompressionStream('gzip'));

export async function encodeBackup(
  snapshot: Snapshot,
  key: CryptoKey,
  info: { app: string; createdAt: string; keyring: Keyring },
): Promise<Uint8Array<ArrayBuffer>> {
  const header: BackupHeader = { format: BACKUP_FORMAT, ...info, schema: snapshot.schema };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, headerBytes.length);
  const prefix = concatBytes(MAGIC, length, headerBytes);

  const iv = randomBytes(12);
  const payload = await gzip(new TextEncoder().encode(JSON.stringify(snapshot)));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: prefix },
    key,
    payload,
  );
  return concatBytes(prefix, iv, new Uint8Array(sealed));
}

function split(bytes: Uint8Array<ArrayBuffer>) {
  const notBackup = () => new BackupFileError('Ce fichier n’est pas une sauvegarde Life Hub.');
  if (bytes.length < MAGIC.length + 4 || MAGIC.some((b, i) => bytes[i] !== b)) throw notBackup();
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(MAGIC.length);
  const end = MAGIC.length + 4 + length;
  if (end + 12 + 16 > bytes.length) throw notBackup();
  let header: BackupHeader;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(MAGIC.length + 4, end)));
  } catch {
    throw notBackup();
  }
  return { header, prefix: bytes.slice(0, end), body: bytes.subarray(end) };
}

/** En-tête seul (date, trousseau), sans clé. Refuse un format plus récent. */
export function readBackupHeader(bytes: Uint8Array<ArrayBuffer>): BackupHeader {
  const { header } = split(bytes);
  if (typeof header.format !== 'number') {
    throw new BackupFileError('Ce fichier n’est pas une sauvegarde Life Hub.');
  }
  if (header.format > BACKUP_FORMAT) {
    throw new BackupFileError(
      'Cette sauvegarde vient d’une version plus récente de Life Hub : mets l’appli à jour.',
    );
  }
  if (!isKeyring(header.keyring)) throw new BackupFileError('Sauvegarde incomplète.');
  return header;
}

export async function decodeBackup(
  bytes: Uint8Array<ArrayBuffer>,
  key: CryptoKey,
): Promise<Snapshot> {
  readBackupHeader(bytes);
  const { prefix, body } = split(bytes);
  let payload: Uint8Array<ArrayBuffer>;
  try {
    payload = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: body.slice(0, 12), additionalData: prefix },
        key,
        body.slice(12),
      ),
    );
  } catch {
    throw new BackupFileError('Sauvegarde abîmée ou modifiée : impossible de la lire.');
  }
  const snapshot: unknown = JSON.parse(new TextDecoder().decode(await gunzip(payload)));
  if (!isSnapshot(snapshot)) throw new BackupFileError('Sauvegarde incomplète.');
  return snapshot;
}

/** Nom de fichier daté, triable : 2026-12-18T09-30-00Z.lifehub */
export function backupFileName(createdAt: string): string {
  return `${createdAt.slice(0, 19).replace(/:/g, '-')}Z${BACKUP_EXTENSION}`;
}

export function dateFromFileName(name: string): string | null {
  const m = /(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.lifehub$/.exec(name);
  return m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}.000Z` : null;
}
