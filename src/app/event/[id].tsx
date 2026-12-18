import { useLocalSearchParams } from 'expo-router';

import { EventScreen } from '@/core/agenda';
import { MODULES } from '@/modules/registry';

export default function EventRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EventScreen key={id} id={id} modules={MODULES} />;
}
