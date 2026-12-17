import { Text } from 'react-native';

import { useAuth } from '@/core/auth';
import { EmptyState, Screen, useTheme } from '@/core/ui';

function greeting(hour: number): string {
  if (hour < 5 || hour >= 18) return 'Bonsoir';
  return 'Bonjour';
}

export default function TodayScreen() {
  const theme = useTheme();
  const { account } = useAuth();
  const firstName = account.name?.split(/\s+/)[0];
  const now = new Date();
  const date = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Screen title={firstName ? `${greeting(now.getHours())} ${firstName}` : 'Aujourd’hui'}>
      <Text
        style={[
          theme.typography.body,
          { color: theme.accents.yellow.strong, marginTop: -theme.spacing.md, fontWeight: '600' },
        ]}
      >
        {date.charAt(0).toUpperCase() + date.slice(1)}
      </Text>
      <EmptyState
        icon="wb_sunny"
        accent="yellow"
        title="Rien pour l’instant"
        message="Tes rappels et événements apparaîtront ici."
      />
    </Screen>
  );
}
