import { useLocalSearchParams } from 'expo-router';

import { FriendDetailScreen } from '@/modules/friends';

export default function FriendDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FriendDetailScreen key={id} id={id} />;
}
