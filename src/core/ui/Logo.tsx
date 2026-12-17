import { Image } from 'react-native';

interface LogoProps {
  size?: number;
}

/**
 * Logo de l'appli (public/logo.svg, servi à la racine et mis en cache hors ligne).
 * Coins arrondis comme une icône iOS (≈ 22 % de la taille).
 */
export function Logo({ size = 32 }: LogoProps) {
  return (
    <Image
      source={{ uri: '/logo.svg', width: size, height: size }}
      style={{ width: size, height: size, borderRadius: size * 0.22 }}
      accessibilityLabel="Life Hub"
    />
  );
}
