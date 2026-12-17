import { useLocalSearchParams } from 'expo-router';

import { FriendFormScreen } from '@/modules/friends';

export default function EditFriend() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FriendFormScreen key={id} id={id} />;
}
