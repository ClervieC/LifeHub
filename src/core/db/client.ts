import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { openDatabaseAsync, type SQLiteBindValue, type SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'lifehub.db';

export type Db = SqliteRemoteDatabase;

export interface DbHandle {
  /** Connexion expo-sqlite brute (migrations, PRAGMA, écouteurs de changements). */
  sqlite: SQLiteDatabase;
  /** Drizzle, à utiliser pour toutes les requêtes métier. */
  db: Db;
}

/**
 * Drizzle en mode « proxy » au-dessus de l'API async d'expo-sqlite.
 * Le driver Drizzle pour Expo est synchrone, ce qui ne marche pas
 * sur le web sans isolation cross-origin. Ce proxy marche partout.
 */
function createDrizzle(sqlite: SQLiteDatabase): Db {
  return drizzle(async (sql, params, method) => {
    const statement = await sqlite.prepareAsync(sql);
    try {
      const result = await statement.executeForRawResultAsync(params as SQLiteBindValue[]);
      if (method === 'run') return { rows: [] };
      const rows = await result.getAllAsync();
      // 'get' attend une seule ligne (tableau de valeurs), pas une liste.
      return { rows: method === 'get' ? (rows[0] ?? []) : rows };
    } finally {
      await statement.finalizeAsync();
    }
  });
}

let opening: Promise<DbHandle> | null = null;

/** Ouvre la base une seule fois. Les appels suivants renvoient la même connexion. */
export function openDb(): Promise<DbHandle> {
  opening ??= (async () => {
    const sqlite = await openDatabaseAsync(DATABASE_NAME, { enableChangeListener: true });
    await sqlite.execAsync('PRAGMA foreign_keys = ON;');
    // Demande au navigateur de ne pas évincer les données (Safari peut sinon les purger).
    void navigator.storage?.persist?.().catch(() => false);
    return { sqlite, db: createDrizzle(sqlite) };
  })().catch((error: unknown) => {
    opening = null; // permet de réessayer
    throw error;
  });
  return opening;
}
