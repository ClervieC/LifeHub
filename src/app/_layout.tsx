import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, LoginScreen } from '@/core/auth';
import { AutoBackup } from '@/core/backup';
import { DbProvider } from '@/core/db';
import { LockProvider } from '@/core/security';

/**
 * Compte → verrou Face ID → base locale du compte → écrans.
 * Chaque compte a son propre espace (base, clé, réglages) : `key` remonte tout au changement.
 */
export default function RootLayout() {
  // Police des titres, servie depuis l'appli (paquet npm), pas depuis Google Fonts.
  const [fontsLoaded, fontError] = useFonts({ Fraunces_600SemiBold });
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <AuthProvider signedOut={LoginScreen}>
        {(space) => (
          <LockProvider key={space.userId}>
            <DbProvider key={space.dbName} name={space.dbName}>
              <AutoBackup />
              <Stack screenOptions={{ headerShown: false }} />
            </DbProvider>
          </LockProvider>
        )}
      </AuthProvider>
    </SafeAreaProvider>
  );
}
