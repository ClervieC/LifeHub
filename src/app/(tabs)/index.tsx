import { EmptyState, Screen } from '@/core/ui';

export default function TodayScreen() {
  return (
    <Screen title="Aujourd’hui">
      <EmptyState
        icon="today"
        title="Rien pour l’instant"
        message="Tes rappels et événements apparaîtront ici."
      />
    </Screen>
  );
}
