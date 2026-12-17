import { useWindowDimensions } from 'react-native';

/** Largeur à partir de laquelle on passe en mise en page « bureau » (barre latérale). */
export const WIDE_BREAKPOINT = 768;
/** Largeur max du contenu sur grand écran, pour garder des lignes lisibles. */
export const CONTENT_MAX_WIDTH = 880;

export function useLayout() {
  const { width } = useWindowDimensions();
  return { isWide: width >= WIDE_BREAKPOINT };
}
