import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DbProvider } from '@/core/db';
import { LockProvider } from '@/core/security';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <LockProvider>
        <DbProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </DbProvider>
      </LockProvider>
    </SafeAreaProvider>
  );
}
