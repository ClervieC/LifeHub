/**
 * Sauvegarde automatique, quotidienne. Une PWA n'a pas de tâche de fond (et Safari ne dit
 * pas si on est en Wi-Fi) : on vérifie au lancement et à chaque retour dans l'appli.
 * Conditions : compte connecté, en ligne, phrase de passe créée, dernière sauvegarde > 24 h,
 * et pas d'essai raté dans l'heure.
 */
import { useEffect } from 'react';

import { authConfigured } from '../auth/supabase';
import { useDatabase } from '../db';
import { backupNow, hasMasterKey, readBackupState, type BackupState } from './service';
import type { SqlRunner } from './snapshot';

const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;

export function isBackupDue(state: BackupState, now: number): boolean {
  const last = state.lastAt ? Date.parse(state.lastAt) : 0;
  const attempt = state.lastAttemptAt ? Date.parse(state.lastAttemptAt) : 0;
  return now - last >= DAY_MS && now - attempt >= RETRY_MS;
}

let running = false;

export async function maybeAutoBackup(sqlite: SqlRunner): Promise<void> {
  if (running || !authConfigured || !navigator.onLine) return;
  if (!isBackupDue(readBackupState(), Date.now())) return;
  running = true;
  try {
    if (await hasMasterKey()) await backupNow(sqlite);
  } catch {
    // Erreur mémorisée par backupNow, affichée dans Réglages › Sauvegarde.
  } finally {
    running = false;
  }
}

/** Monté une fois sous DbProvider. */
export function AutoBackup(): null {
  const { sqlite } = useDatabase();
  useEffect(() => {
    if (!authConfigured) return;
    const run = () => {
      if (document.visibilityState === 'visible') void maybeAutoBackup(sqlite);
    };
    // Laisse l'appli démarrer avant d'exporter la base.
    const timer = setTimeout(run, 5000);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('online', run);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('online', run);
    };
  }, [sqlite]);
  return null;
}
