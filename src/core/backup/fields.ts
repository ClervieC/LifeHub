/**
 * Champs chiffrés déclarés par les modules (registre : `encryptedFields`).
 * - À la création de la clé maître : rechiffrement v1 (clé de l'appareil) → v2 (clé maître).
 * - Export en clair : déchiffrement dans une copie de l'instantané.
 */
import { isDeviceEncrypted, isEncrypted, type FieldCipher } from '../crypto/fieldCipher';
import type { Snapshot, SqlRunner } from './snapshot';

export interface EncryptedField {
  table: string;
  column: string;
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Rechiffre avec `cipher` (qui doit écrire en v2) les valeurs encore en v1. */
export async function reencryptDeviceFields(
  db: SqlRunner,
  fields: readonly EncryptedField[],
  cipher: FieldCipher,
): Promise<number> {
  let count = 0;
  for (const { table, column } of fields) {
    const rows = await db.getAllAsync<{ id: number; value: string }>(
      `SELECT rowid AS id, ${quote(column)} AS value FROM ${quote(table)}
       WHERE ${quote(column)} LIKE 'v1:%'`,
    );
    for (const row of rows) {
      if (!isDeviceEncrypted(row.value)) continue;
      const next = await cipher.encrypt(await cipher.decrypt(row.value));
      await db.runAsync(
        `UPDATE ${quote(table)} SET ${quote(column)} = ? WHERE rowid = ?`,
        next,
        row.id,
      );
      count++;
    }
  }
  return count;
}

/** Copie de l'instantané avec les champs sensibles en clair (export JSON non chiffré). */
export async function decryptSnapshotFields(
  snapshot: Snapshot,
  fields: readonly EncryptedField[],
  cipher: FieldCipher,
): Promise<Snapshot> {
  const tables = { ...snapshot.tables };
  for (const { table, column } of fields) {
    const rows = tables[table];
    if (!rows) continue;
    tables[table] = await Promise.all(
      rows.map(async (row) => {
        const value = row[column];
        if (typeof value !== 'string' || !isEncrypted(value)) return row;
        return { ...row, [column]: await cipher.decrypt(value) };
      }),
    );
  }
  return { ...snapshot, tables };
}
