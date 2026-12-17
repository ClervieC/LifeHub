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

let initializing: Promise<DbHandle> | null = null;

/** Ouverture + migrations, une seule fois même si l'effet est rejoué (StrictMode). */
function initDatabase(): Promise<DbHandle> {
  initializing ??= (async () => {
    const handle = await openDb();
    await runMigrations(handle.sqlite, migrations);
    // Tâches de démarrage, en arrière-plan : elles ne bloquent pas l'affichage.
    void purgeTrash(handle.db)
      .catch(() => 0)
      .then(() => scheduleSync(handle.db));
    return handle;
  })().catch((error: unknown) => {
    initializing = null;
    throw error;
  });
  return initializing;
}

type State =
  | { status: 'loading' }
  | { status: 'ready'; handle: DbHandle }
  | { status: 'error'; message: string };

/** Ouvre la base, applique les migrations, puis rend l'appli. */
export function DbProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    initDatabase()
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
  }, []);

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
