import { Image, StyleSheet, Text, View } from 'react-native';

import { accentFor, DISPLAY_FONT, useTheme } from './theme';

interface AvatarProps {
  /** data:… ou URL ; sinon les initiales. */
  uri?: string | null;
  initials: string;
  size?: number;
  /** Sert à choisir une couleur stable (le nom complet). Par défaut : les initiales. */
  colorKey?: string;
}

/** Photo ronde, ou initiales sur une pastille colorée (même personne → même couleur). */
export function Avatar({ uri, initials, size = 40, colorKey }: AvatarProps) {
  const theme = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[box, styles.image]} />;
  const tint = theme.accents[accentFor(colorKey ?? initials)];
  return (
    <View style={[box, styles.center, { backgroundColor: tint.soft }]}>
      <Text style={{ color: tint.strong, fontSize: size * 0.4, fontFamily: DISPLAY_FONT }}>
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { resizeMode: 'cover' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
