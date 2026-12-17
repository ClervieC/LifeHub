import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon, type IconName } from './Icon';
import { useTheme, type AccentName } from './theme';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  /** Puce teintée (goûts, tags…) ; sinon neutre. */
  accent?: AccentName;
}

/** Puce : filtre sélectionnable ou étiquette. */
export function Chip({ label, selected = false, onPress, icon, accent }: ChipProps) {
  const theme = useTheme();
  const tint = accent ? theme.accents[accent] : null;
  const bg = selected ? theme.colors.primary : (tint?.soft ?? theme.colors.surfaceAlt);
  const fg = selected ? theme.colors.textInverse : (tint?.strong ?? theme.colors.text);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected } : undefined}
      style={({ pressed }) => [
        styles.chip,
        {
          gap: theme.spacing.xs,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.full,
          backgroundColor: bg,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text numberOfLines={1} style={[theme.typography.caption, { color: fg, fontWeight: '500' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', minHeight: 30 },
});
