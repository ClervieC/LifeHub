import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './Icon';
import { useTheme } from './theme';

interface ListItemProps {
  title: string;
  subtitle?: string;
  /** Élément à gauche : avatar, icône… */
  left?: ReactNode;
  /** Valeur texte ou élément (Switch…) à droite. */
  right?: ReactNode;
  onPress?: () => void;
  /** Masque le séparateur du bas (dernier élément d'une Card). */
  last?: boolean;
  destructive?: boolean;
}

export function ListItem({
  title,
  subtitle,
  left,
  right,
  onPress,
  last,
  destructive,
}: ListItemProps) {
  const theme = useTheme();
  const rightNode =
    typeof right === 'string' ? (
      <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>{right}</Text>
    ) : (
      right
    );

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        {
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm + 2,
          gap: theme.spacing.md,
          backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent',
          borderBottomColor: theme.colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      {left}
      <View style={styles.texts}>
        <Text
          numberOfLines={1}
          style={[
            theme.typography.body,
            { color: destructive ? theme.colors.danger : theme.colors.text },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={2}
            style={[theme.typography.caption, { color: theme.colors.textMuted }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightNode}
      {onPress && typeof right !== 'object' ? (
        <Icon name="chevron_right" size={13} color={theme.colors.textMuted} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  texts: { flex: 1, gap: 2 },
});
