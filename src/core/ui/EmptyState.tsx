import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { useTheme, type AccentName } from './theme';

interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: IconName;
  accent?: AccentName;
  action?: { label: string; onPress: () => void };
}

export function EmptyState({ title, message, icon, action, accent = 'lavender' }: EmptyStateProps) {
  const theme = useTheme();
  const tint = theme.accents[accent];
  return (
    <View style={[styles.container, { padding: theme.spacing.xl, gap: theme.spacing.sm }]}>
      {icon ? (
        <View style={[styles.badge, { backgroundColor: tint.soft }]}>
          <Icon name={icon} size={34} color={tint.strong} />
        </View>
      ) : null}
      <Text style={[theme.typography.heading, styles.center, { color: theme.colors.text }]}>
        {title}
      </Text>
      {message ? (
        <Text style={[theme.typography.body, styles.center, { color: theme.colors.textMuted }]}>
          {message}
        </Text>
      ) : null}
      {action ? (
        <View style={{ marginTop: theme.spacing.sm }}>
          <Button label={action.label} onPress={action.onPress} variant="secondary" size="sm" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
