import { Stack } from 'expo-router';

/** Pile de navigation du module Amis (liste → fiche → modification). */
export default function FriendsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
