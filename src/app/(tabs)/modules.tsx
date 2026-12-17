import { EmptyState, Screen } from '@/core/ui';

export default function ModulesScreen() {
  return (
    <Screen title="Modules">
      <EmptyState
        icon="apps"
        title="Aucun module"
        message="Les modules (Amis, Famille, Logement…) arriveront ici."
      />
    </Screen>
  );
}
