import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import migrations from '../../../drizzle/migrations';
import { purgeTrash } from '../data/trash';
import { scheduleSync } from '../notifications/sync';
import { useTheme } from '../ui/theme';
import { openDb, type DbHandle } from './client';
import { runMigrations } from './migrator';

const DbContext = createContext<DbHandle | null>(null);

/** Connexion à la base, disponible une fois les migrations passées. */
export function useDatabase(): DbHandle {
  const handle = useContext(DbContext);
  if (!handle) throw new Error('useDatabase doit être utilisé sous <DbProvider>');
  return handle;
}

const initializing = new Map<string, Promise<DbHandle>>();

/** Ouverture + migrations, une seule fois par base même si l'effet est rejoué (StrictMode). */
function initDatabase(name: string): Promise<DbHandle> {
  const existing = initializing.get(name);
  if (existing) return existing;
  const promise = (async () => {
    const handle = await openDb(name);
    await runMigrations(handle.sqlite, migrations);
    // Tâches de démarrage, en arrière-plan : elles ne bloquent pas l'affichage.
    void purgeTrash(handle.db)
      .catch(() => 0)
      .then(() => scheduleSync(handle.db));
    return handle;
  })().catch((error: unknown) => {
    initializing.delete(name);
    throw error;
  });
  initializing.set(name, promise);
  return promise;
}

type State =
  | { status: 'loading' }
  | { status: 'ready'; handle: DbHandle }
  | { status: 'error'; message: string };

/** Ouvre la base du compte connecté, applique les migrations, puis rend l'appli. */
export function DbProvider({ name, children }: { name: string; children: ReactNode }) {
  const theme = useTheme();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    initDatabase(name)
      .then((handle) => {
        if (!cancelled) setState({ status: 'ready', handle });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  if (state.status === 'error') {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <Text style={[theme.typography.heading, { color: theme.colors.danger }]}>
          Erreur de base de données
        </Text>
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
          {state.message}
        </Text>
      </View>
    );
  }

  if (state.status === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }

  return <DbContext.Provider value={state.handle}>{children}</DbContext.Provider>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
});
