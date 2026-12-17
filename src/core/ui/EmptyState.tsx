import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { useTheme } from './theme';

interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: IconName;
  action?: { label: string; onPress: () => void };
}

export function EmptyState({ title, message, icon, action }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View style={[styles.container, { padding: theme.spacing.xl, gap: theme.spacing.sm }]}>
      {icon ? <Icon name={icon} size={36} color={theme.colors.textMuted} /> : null}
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
});
