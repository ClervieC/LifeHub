/**
 * Base SQLite en mémoire pour les tests (Node 24, module natif node:sqlite).
 * Même Drizzle (sqlite-proxy) et même exécuteur de migrations que l'appli.
 * Ne jamais importer depuis le code de l'appli.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';

import type { SqlRunner } from '../backup/snapshot';
import type { Db } from './client';
import { runMigrations, type MigrationBundle, type MigrationExecutor } from './migrator';

function loadMigrations(): MigrationBundle {
  const dir = path.resolve(__dirname, '../../../drizzle');
  const journal = JSON.parse(fs.readFileSync(path.join(dir, 'meta/_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string; when: number }[];
  };
  const migrations: Record<string, string> = {};
  for (const entry of journal.entries) {
    migrations[`m${String(entry.idx).padStart(4, '0')}`] = fs.readFileSync(
      path.join(dir, `${entry.tag}.sql`),
      'utf8',
    );
  }
  return { journal, migrations };
}

export interface TestDatabase {
  db: Db;
  raw: DatabaseSync;
  /** Même interface que la connexion expo-sqlite brute (sauvegarde, restauration). */
  sqlite: SqlRunner;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');

  const executor: MigrationExecutor & SqlRunner = {
    execAsync: async (source) => raw.exec(source),
    getAllAsync: async <T>(source: string, ...params: SQLInputValue[]) =>
      raw.prepare(source).all(...params) as T[],
    runAsync: async (source: string, ...params: SQLInputValue[]) =>
      raw.prepare(source).run(...params),
    withTransactionAsync: async (task) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  await runMigrations(executor, loadMigrations());

  const db = drizzle(async (sql, params, method) => {
    const statement = raw.prepare(sql);
    const values = params as SQLInputValue[];
    if (method === 'run') {
      statement.run(...values);
      return { rows: [] };
    }
    statement.setReturnArrays(true);
    const rows = statement.all(...values) as unknown as unknown[][];
    return { rows: method === 'get' ? (rows[0] ?? []) : rows };
  });

  return { db, raw, sqlite: executor };
}
