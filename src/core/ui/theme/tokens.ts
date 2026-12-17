import type { TextStyle } from 'react-native';

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textInverse: string;
  primary: string;
  primaryPressed: string;
  danger: string;
  success: string;
  warning: string;
}

const light: Palette = {
  background: '#F4F4F6',
  surface: '#FFFFFF',
  surfaceAlt: '#EBEBEF',
  border: '#DCDCE2',
  text: '#16161A',
  textMuted: '#6B6B76',
  textInverse: '#FFFFFF',
  primary: '#4F46E5',
  primaryPressed: '#4338CA',
  danger: '#DC2626',
  success: '#16A34A',
  warning: '#D97706',
};

const dark: Palette = {
  background: '#0E0E11',
  surface: '#1A1A1F',
  surfaceAlt: '#24242B',
  border: '#2E2E37',
  text: '#F2F2F5',
  textMuted: '#9A9AA6',
  textInverse: '#FFFFFF',
  primary: '#818CF8',
  primaryPressed: '#6366F1',
  danger: '#F87171',
  success: '#4ADE80',
  warning: '#FBBF24',
};

export const palettes: Record<ColorScheme, Palette> = { light, dark };

/** Échelle d'espacement sur une base 4 : UI dense. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  full: 999,
} as const;

export const typography = {
  title: { fontSize: 28, fontWeight: '700', letterSpacing: 0.2 },
  heading: { fontSize: 18, fontWeight: '600' },
  // 16 px minimum : en dessous, iOS zoome sur les champs au focus.
  body: { fontSize: 16, fontWeight: '400' },
  bodyStrong: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 13, fontWeight: '400' },
  overline: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
} as const satisfies Record<string, TextStyle>;

export interface Theme {
  scheme: ColorScheme;
  colors: Palette;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
}

export function buildTheme(scheme: ColorScheme): Theme {
  return { scheme, colors: palettes[scheme], spacing, radius, typography };
}
