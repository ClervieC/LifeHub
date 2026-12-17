import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { openDatabaseAsync, type SQLiteBindValue, type SQLiteDatabase } from 'expo-sqlite';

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

/** Fichier OPFS encore verrouillé (autre onglet, ou page précédente pas encore fermée). */
export function isLockedError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /Access Handle|NoModificationAllowed|database is locked/i.test(message);
}

/**
 * Au rechargement, la page précédente peut tenir le fichier SQLite (OPFS) encore
 * quelques centaines de ms : on réessaie pendant ~5 s avant d'abandonner.
 */
async function openWithRetry(name: string): Promise<SQLiteDatabase> {
  for (let attempt = 0; ; attempt++) {
    try {
      const sqlite = await openDatabaseAsync(name, { enableChangeListener: true });
      await sqlite.execAsync('PRAGMA foreign_keys = ON;');
      return sqlite;
    } catch (error) {
      if (!isLockedError(error)) throw error;
      if (attempt >= 15) {
        throw new Error(
          'La base est déjà ouverte ailleurs (un autre onglet de Life Hub ?). Ferme-le puis recharge.',
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 150 + attempt * 50));
    }
  }
}

const opening = new Map<string, Promise<DbHandle>>();

/**
 * Ouvre la base d'un compte (une par compte, voir src/core/auth/space.ts) une seule fois :
 * les appels suivants renvoient la même connexion.
 */
export function openDb(name: string): Promise<DbHandle> {
  const existing = opening.get(name);
  if (existing) return existing;
  const promise = (async () => {
    const sqlite = await openWithRetry(name);
    // Demande au navigateur de ne pas évincer les données (Safari peut sinon les purger).
    void navigator.storage?.persist?.().catch(() => false);
    return { sqlite, db: createDrizzle(sqlite) };
  })().catch((error: unknown) => {
    opening.delete(name); // permet de réessayer
    throw error;
  });
  opening.set(name, promise);
  return promise;
}
