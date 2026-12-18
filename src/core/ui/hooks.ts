import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

/**
 * Charge des données à chaque fois que l'écran reprend le focus
 * (retour depuis le formulaire, la fiche…).
 */
export function useFocusData<T>(load: () => Promise<T>): {
  data: T | undefined;
  /** false tant que le premier chargement n'est pas terminé. */
  loaded: boolean;
  error: string | null;
  reload: () => void;
} {
  const [state, setState] = useState<{ value: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      load().then(
        (value) => {
          if (!active) return;
          setState({ value });
          setError(null);
        },
        (e: unknown) => active && setError(e instanceof Error ? e.message : String(e)),
      );
      return () => {
        active = false;
      };
      // version : rechargement manuel
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, version]),
  );

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data: state?.value, loaded: state !== null, error, reload };
}

/** Heure courante, rafraîchie toutes les `intervalMs` (horloges en direct). */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
