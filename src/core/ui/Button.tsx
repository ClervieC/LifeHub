import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { useTheme, type Theme } from './theme';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: 'sm' | 'md';
  disabled?: boolean;
  loading?: boolean;
}

function variantColors(theme: Theme, variant: Variant, pressed: boolean) {
  const c = theme.colors;
  switch (variant) {
    case 'primary':
      return { bg: pressed ? c.primaryPressed : c.primary, fg: c.textInverse, border: c.primary };
    case 'danger':
      return { bg: pressed ? c.surfaceAlt : c.surface, fg: c.danger, border: c.danger };
    case 'secondary':
      return { bg: pressed ? c.surfaceAlt : c.surface, fg: c.text, border: c.border };
    case 'ghost':
      return { bg: pressed ? c.surfaceAlt : 'transparent', fg: c.primary, border: 'transparent' };
  }
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled,
  loading,
}: ButtonProps) {
  const theme = useTheme();
  const inactive = !!(disabled || loading);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => {
        const v = variantColors(theme, variant, pressed);
        return [
          styles.base,
          {
            backgroundColor: v.bg,
            borderColor: v.border,
            borderRadius: theme.radius.sm,
            minHeight: size === 'sm' ? 32 : 44,
            paddingHorizontal: size === 'sm' ? theme.spacing.md : theme.spacing.lg,
            opacity: inactive ? 0.5 : 1,
          },
        ];
      }}
    >
      {({ pressed }) => {
        const v = variantColors(theme, variant, pressed);
        return loading ? (
          <ActivityIndicator color={v.fg} />
        ) : (
          <Text
            style={[
              size === 'sm' ? theme.typography.caption : theme.typography.bodyStrong,
              { color: v.fg },
            ]}
          >
            {label}
          </Text>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
