import { router } from 'expo-router';

import { Card, Icon, ListItem, Screen, useTheme } from '@/core/ui';

export default function ModulesScreen() {
  const theme = useTheme();
  return (
    <Screen title="Modules">
      <Card flush footer="Famille, Animaux, Logement… arriveront ici.">
        <ListItem
          title="Amis"
          subtitle="Fiches, anniversaires, contacts"
          left={<Icon name="group" size={20} color={theme.colors.primary} />}
          onPress={() => router.push('/friends')}
          last
        />
      </Card>
    </Screen>
  );
}
