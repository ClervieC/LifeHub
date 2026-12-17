/**
 * Exécuteur de migrations maison, async, identique sur iOS, Android et web.
 *
 * Il lit le format produit par drizzle-kit (drizzle/migrations.js : journal + SQL)
 * mais n'utilise pas le migrateur de Drizzle pour Expo, qui est synchrone :
 * sur le web, les appels SQLite synchrones exigent SharedArrayBuffer.
 */

export interface MigrationBundle {
  journal: { entries: { idx: number; tag: string; when: number }[] };
  migrations: Record<string, string>;
}

/** Sous-ensemble de SQLiteDatabase utilisé ici, pour pouvoir le simuler en test. */
export interface MigrationExecutor {
  execAsync(source: string): Promise<void>;
  getAllAsync<T>(source: string): Promise<T[]>;
  runAsync(source: string, ...params: (string | number)[]): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export const MIGRATIONS_TABLE = '_migrations';
const BREAKPOINT = '--> statement-breakpoint';

export function migrationKey(idx: number): string {
  return `m${idx.toString().padStart(4, '0')}`;
}

/** Applique dans l'ordre les migrations absentes. Renvoie les tags appliqués. */
export async function runMigrations(
  db: MigrationExecutor,
  bundle: MigrationBundle,
): Promise<string[]> {
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      idx INTEGER PRIMARY KEY NOT NULL,
      tag TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );`,
  );

  const rows = await db.getAllAsync<{ idx: number }>(`SELECT idx FROM ${MIGRATIONS_TABLE}`);
  const done = new Set(rows.map((r) => r.idx));
  const pending = [...bundle.journal.entries]
    .sort((a, b) => a.idx - b.idx)
    .filter((e) => !done.has(e.idx));

  const applied: string[] = [];
  for (const entry of pending) {
    const source = bundle.migrations[migrationKey(entry.idx)];
    if (source === undefined) throw new Error(`Migration manquante : ${entry.tag}`);

    // Une migration = une transaction : elle passe en entier ou pas du tout.
    await db.withTransactionAsync(async () => {
      for (const statement of source.split(BREAKPOINT)) {
        if (statement.trim()) await db.execAsync(statement);
      }
      await db.runAsync(
        `INSERT INTO ${MIGRATIONS_TABLE} (idx, tag, applied_at) VALUES (?, ?, ?)`,
        entry.idx,
        entry.tag,
        Date.now(),
      );
    });
    applied.push(entry.tag);
  }
  return applied;
}

export async function countAppliedMigrations(db: MigrationExecutor): Promise<number> {
  const rows = await db.getAllAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM ${MIGRATIONS_TABLE}`,
  );
  return rows[0]?.count ?? 0;
}
