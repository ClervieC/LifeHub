import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useTheme } from './theme';

interface CardProps {
  title?: string;
  /** Petit texte explicatif sous la carte. */
  footer?: string;
  children?: ReactNode;
  /** Retire le padding interne, pour empiler des ListItem bord à bord. */
  flush?: boolean;
  style?: ViewStyle;
}

export function Card({ title, footer, children, flush = false, style }: CardProps) {
  const theme = useTheme();
  const muted = { color: theme.colors.textMuted, marginHorizontal: theme.spacing.xs };
  return (
    <View style={[{ gap: theme.spacing.xs }, style]}>
      {title ? <Text style={[theme.typography.overline, muted]}>{title}</Text> : null}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.md,
            padding: flush ? 0 : theme.spacing.md,
          },
        ]}
      >
        {children}
      </View>
      {footer ? <Text style={[theme.typography.caption, muted]}>{footer}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
});
