import type { TextStyle } from 'react-native';

/**
 * Thème « Carnet » : les couleurs du logo. Fond papier crème, bleu nuit, et une couleur
 * d'accent par module (corail, lavande, menthe, jaune, pêche). Le mode sombre est
 * bleu nuit, pas noir.
 */
export type ColorScheme = 'light' | 'dark';

export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  /** Texte posé sur `primary`. */
  textInverse: string;
  primary: string;
  primaryPressed: string;
  danger: string;
  success: string;
  warning: string;
}

/** Couleurs du logo (assets/logo-3c-carnet-complet.svg). */
export const BRAND = {
  navy: '#2B2A5C',
  cream: '#F6F1EA',
  coral: '#E8875F',
  peach: '#FFB38A',
  yellow: '#F5C451',
  mint: '#7CC4A8',
  lavender: '#B9B6E0',
} as const;

export type AccentName = 'coral' | 'peach' | 'yellow' | 'mint' | 'lavender' | 'navy';

/** Une teinte d'accent : `strong` pour icônes/texte, `soft` pour les fonds (pastilles, avatars). */
export interface Accent {
  strong: string;
  soft: string;
}

const light: Palette = {
  background: BRAND.cream,
  surface: '#FFFDF9',
  surfaceAlt: '#EFE7DC',
  border: '#E4D9CA',
  text: '#232248',
  textMuted: '#6F6B88',
  textInverse: '#FFFFFF',
  primary: BRAND.navy,
  primaryPressed: '#1E1D45',
  danger: '#C8553D',
  success: '#3B9775',
  warning: '#C7891A',
};

const dark: Palette = {
  background: '#1B1A3A',
  surface: '#24234A',
  surfaceAlt: '#2F2E5A',
  border: '#3B3A6A',
  text: BRAND.cream,
  textMuted: '#ABA8CB',
  textInverse: '#1B1A3A',
  primary: BRAND.lavender,
  primaryPressed: '#9F9BD6',
  danger: '#F08C74',
  success: '#8ED3B6',
  warning: '#F5C451',
};

export const palettes: Record<ColorScheme, Palette> = { light, dark };

const accents: Record<ColorScheme, Record<AccentName, Accent>> = {
  light: {
    coral: { strong: '#D5683E', soft: '#FBE2D6' },
    peach: { strong: '#D9773F', soft: '#FFE9DA' },
    yellow: { strong: '#B98110', soft: '#FCEFCB' },
    mint: { strong: '#3B9775', soft: '#DCF0E7' },
    lavender: { strong: '#5D57A6', soft: '#E8E6F7' },
    navy: { strong: BRAND.navy, soft: '#E2E1F0' },
  },
  dark: {
    coral: { strong: '#F29B78', soft: '#4A3150' },
    peach: { strong: '#FFB38A', soft: '#4A3752' },
    yellow: { strong: '#F5C451', soft: '#433E4A' },
    mint: { strong: '#8ED3B6', soft: '#2B4256' },
    lavender: { strong: '#C9C6EE', soft: '#3A3870' },
    navy: { strong: '#C9C6EE', soft: '#33326A' },
  },
};

/** Couleur de chaque module (onglets, icônes, en-têtes). */
export const MODULE_ACCENTS = {
  today: 'yellow',
  calendar: 'yellow',
  friends: 'coral',
  family: 'lavender',
  pets: 'mint',
  home: 'peach',
  modules: 'lavender',
  settings: 'mint',
} as const satisfies Record<string, AccentName>;

/** Accents pour colorer des éléments sans module (avatars par nom…), dans un ordre fixe. */
export const ROTATING_ACCENTS: readonly AccentName[] = [
  'coral',
  'lavender',
  'mint',
  'yellow',
  'peach',
];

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
  sm: 8,
  md: 14,
  lg: 18,
  full: 999,
} as const;

/** Police des titres (src/app/_layout.tsx la charge, depuis le paquet npm, pas Google Fonts). */
export const DISPLAY_FONT = 'Fraunces_600SemiBold';

export const typography = {
  title: { fontSize: 30, fontFamily: DISPLAY_FONT, letterSpacing: -0.3 },
  heading: { fontSize: 19, fontFamily: DISPLAY_FONT },
  // 16 px minimum : en dessous, iOS zoome sur les champs au focus.
  body: { fontSize: 16, fontWeight: '400' },
  bodyStrong: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 13, fontWeight: '400' },
  overline: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
} as const satisfies Record<string, TextStyle>;

export interface Theme {
  scheme: ColorScheme;
  colors: Palette;
  accents: Record<AccentName, Accent>;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
}

export function buildTheme(scheme: ColorScheme): Theme {
  return {
    scheme,
    colors: palettes[scheme],
    accents: accents[scheme],
    spacing,
    radius,
    typography,
  };
}

/** Accent stable pour un texte (même nom → même couleur). */
export function accentFor(key: string): AccentName {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ROTATING_ACCENTS[hash % ROTATING_ACCENTS.length]!;
}
