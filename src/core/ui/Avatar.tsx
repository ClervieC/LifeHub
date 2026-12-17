import { Image, StyleSheet, Text, View } from 'react-native';

import { useTheme } from './theme';

interface AvatarProps {
  /** data:… ou URL ; sinon les initiales. */
  uri?: string | null;
  initials: string;
  size?: number;
}

export function Avatar({ uri, initials, size = 40 }: AvatarProps) {
  const theme = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[box, styles.image]} />;
  return (
    <View style={[box, styles.center, { backgroundColor: theme.colors.surfaceAlt }]}>
      <Text style={{ color: theme.colors.textMuted, fontSize: size * 0.38, fontWeight: '600' }}>
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { resizeMode: 'cover' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
