/**
 * Instantané de la base : toutes les tables (sauf le suivi des migrations), ligne par ligne.
 * Générique : un nouveau module est sauvegardé sans rien déclarer.
 *
 * Restauration : on vide puis on réinsère en UNE transaction (tout ou rien), clés étrangères
 * vérifiées à la fin. Seules les colonnes connues des deux côtés sont copiées : une
 * sauvegarde plus ancienne se restaure dans une base plus récente (colonnes ajoutées =
 * valeur par défaut). Une sauvegarde plus récente que l'appli est refusée.
 */
import { fromBase64, toBase64 } from '../crypto/bytes';
import { MIGRATIONS_TABLE } from '../db/migrator';

export type SqlValue = string | number | null | Uint8Array;
type StoredValue = string | number | null | { $bytes: string };
export type SnapshotRow = Record<string, StoredValue>;

export interface Snapshot {
  /** Dernière migration appliquée (idx du journal drizzle). */
  schema: number;
  tables: Record<string, SnapshotRow[]>;
}

/** Sous-ensemble de SQLiteDatabase (expo-sqlite), simulé en test avec node:sqlite. */
export interface SqlRunner {
  getAllAsync<T>(source: string, ...params: SqlValue[]): Promise<T[]>;
  runAsync(source: string, ...params: SqlValue[]): Promise<unknown>;
  execAsync(source: string): Promise<void>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export class BackupTooNewError extends Error {
  constructor() {
    super('Cette sauvegarde vient d’une version plus récente de Life Hub : mets l’appli à jour.');
    this.name = 'BackupTooNewError';
  }
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function schemaVersion(db: SqlRunner): Promise<number> {
  const [row] = await db.getAllAsync<{ n: number | null }>(
    `SELECT MAX(idx) AS n FROM ${MIGRATIONS_TABLE}`,
  );
  return row?.n ?? -1;
}

/** Tables de données (ni internes à SQLite, ni migrations, ni tables virtuelles). */
export async function dataTables(db: SqlRunner): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> ?
       AND sql NOT LIKE 'CREATE VIRTUAL%'
     ORDER BY name`,
    MIGRATIONS_TABLE,
  );
  return rows.map((r) => r.name);
}

async function columnsOf(db: SqlRunner, table: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${quote(table)})`);
  return rows.map((r) => r.name);
}

function toStored(value: unknown): StoredValue {
  if (value instanceof Uint8Array) return { $bytes: toBase64(value) };
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' || typeof value === 'number' || value === null) return value;
  if (value === undefined) return null;
  throw new Error(`Valeur SQLite inattendue : ${typeof value}`);
}

function fromStored(value: StoredValue | undefined): SqlValue {
  if (value === undefined) return null;
  if (value !== null && typeof value === 'object') return fromBase64(value.$bytes);
  return value;
}

export async function exportSnapshot(db: SqlRunner): Promise<Snapshot> {
  const tables: Snapshot['tables'] = {};
  for (const table of await dataTables(db)) {
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${quote(table)}`);
    tables[table] = rows.map((row) => {
      const out: SnapshotRow = {};
      for (const [column, value] of Object.entries(row)) out[column] = toStored(value);
      return out;
    });
  }
  return { schema: await schemaVersion(db), tables };
}

/** Vérifie la forme d'un instantané lu dans un fichier. */
export function isSnapshot(value: unknown): value is Snapshot {
  const s = value as Snapshot | null;
  return (
    !!s &&
    typeof s.schema === 'number' &&
    !!s.tables &&
    typeof s.tables === 'object' &&
    Object.values(s.tables).every((rows) => Array.isArray(rows))
  );
}

export interface RestoreResult {
  rows: number;
  /** Tables de la sauvegarde inconnues de cette version (ignorées). */
  skipped: string[];
}

/** Remplace TOUTES les données de la base par celles de l'instantané. */
export async function restoreSnapshot(db: SqlRunner, snapshot: Snapshot): Promise<RestoreResult> {
  if (snapshot.schema > (await schemaVersion(db))) throw new BackupTooNewError();

  const tables = await dataTables(db);
  const columns = new Map<string, string[]>();
  for (const table of tables) columns.set(table, await columnsOf(db, table));
  const skipped = Object.keys(snapshot.tables).filter((t) => !columns.has(t));
  let count = 0;

  await db.withTransactionAsync(async () => {
    // Clés étrangères vérifiées au COMMIT : l'ordre d'insertion n'a pas d'importance.
    await db.execAsync('PRAGMA defer_foreign_keys = ON;');
    for (const table of tables) await db.runAsync(`DELETE FROM ${quote(table)}`);

    for (const [table, rows] of Object.entries(snapshot.tables)) {
      const known = columns.get(table);
      if (!known || rows.length === 0) continue;
      const present = known.filter((c) => rows.some((row) => c in row));
      if (present.length === 0) continue;
      const sql = `INSERT INTO ${quote(table)} (${present.map(quote).join(', ')})
        VALUES (${present.map(() => '?').join(', ')})`;
      for (const row of rows) {
        await db.runAsync(sql, ...present.map((c) => fromStored(row[c])));
        count++;
      }
    }
  });
  return { rows: count, skipped };
}
