import { StyleSheet, Text, View } from 'react-native';

import { Button } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { useTheme } from '../ui/theme';

interface LockScreenProps {
  error: string | null;
  busy: boolean;
  onUnlock: () => void;
}

export function LockScreen({ error, busy, onUnlock }: LockScreenProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background, gap: theme.spacing.md },
      ]}
    >
      <Logo size={88} />
      <Text style={[theme.typography.heading, { color: theme.colors.text }]}>
        Life Hub est verrouillé
      </Text>
      {error ? (
        <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>{error}</Text>
      ) : null}
      <View style={{ marginTop: theme.spacing.sm }}>
        <Button label="Déverrouiller avec Face ID" onPress={onUnlock} loading={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
