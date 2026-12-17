import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { buildTheme, type Theme } from './tokens';

/** Thème courant, suit le réglage clair/sombre du système. */
export function useTheme(): Theme {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return useMemo(() => buildTheme(scheme), [scheme]);
}
