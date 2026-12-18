/**
 * Bandeau d'Aujourd'hui, tant que la phrase de passe n'existe pas sur cet appareil :
 * - nouvel appareil avec des sauvegardes sur le serveur → « Restaurer ta sauvegarde du … » ;
 * - sinon, rappel discret de créer la phrase de passe (« Plus tard » = 7 jours).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Icon, useFocusData, useTheme } from '../ui';
import { listRemoteBackups } from './remote';
import {
  backupDayLabel,
  hasMasterKey,
  isPassphraseReminderSnoozed,
  remoteBackupAvailable,
  snoozePassphraseReminder,
} from './service';

type Banner = { kind: 'restore'; createdAt: string } | { kind: 'create' } | null;

// Une seule requête au serveur par session : la liste ne change pas sans nous.
let latestRemote: Promise<string | null> | null = null;

function latestRemoteBackup(): Promise<string | null> {
  latestRemote ??= listRemoteBackups().then(
    (list) => list[0]?.createdAt ?? null,
    () => {
      latestRemote = null; // hors ligne : on réessaiera
      return null;
    },
  );
  return latestRemote;
}

async function loadBanner(): Promise<Banner> {
  if (await hasMasterKey()) return null;
  if (remoteBackupAvailable && navigator.onLine) {
    const createdAt = await latestRemoteBackup();
    if (createdAt) return { kind: 'restore', createdAt };
  }
  return isPassphraseReminderSnoozed() ? null : { kind: 'create' };
}

export function RestoreBanner() {
  const theme = useTheme();
  const { data } = useFocusData(loadBanner);
  const [hidden, setHidden] = useState(false);
  if (!data || hidden) return null;

  const restore = data.kind === 'restore';
  const accent = theme.accents[restore ? 'peach' : 'mint'];
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: accent.soft, borderRadius: theme.radius.md, gap: theme.spacing.sm },
      ]}
    >
      <Icon
        name={restore ? 'settings_backup_restore' : 'shield_lock'}
        size={22}
        color={accent.strong}
      />
      <Text style={[theme.typography.body, styles.text, { color: theme.colors.text }]}>
        {restore
          ? `Une sauvegarde du ${backupDayLabel(data.createdAt)} existe. Nouvel appareil ?`
          : 'Protège tes données : crée ta phrase de passe pour activer la sauvegarde chiffrée.'}
      </Text>
      <View style={[styles.actions, { gap: theme.spacing.xs }]}>
        <Button
          label={restore ? 'Restaurer' : 'Créer'}
          size="sm"
          onPress={() => router.push('/backup')}
        />
        {restore ? null : (
          <Button
            label="Plus tard"
            size="sm"
            variant="ghost"
            onPress={() => {
              snoozePassphraseReminder();
              setHidden(true);
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', padding: 12 },
  text: { flex: 1, minWidth: 180 },
  actions: { flexDirection: 'row', alignItems: 'center' },
});
