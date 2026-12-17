import Constants from 'expo-constants';

/** Version de l'appli (app.json). */
export function getAppVersion(): string {
  return Constants.expoConfig?.version ?? '?';
}
