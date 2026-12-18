import { useEffect, useState } from 'react';
import { Switch } from 'react-native';
import { router } from 'expo-router';

import { authConfigured, useAuth } from '@/core/auth';
import { backupDateLabel, hasMasterKey, readBackupState } from '@/core/backup';
import { countAppliedMigrations, useDatabase } from '@/core/db';
import { NotificationsCard } from '@/core/notifications';
import { LOCK_DELAY_OPTIONS, useLock } from '@/core/security';
import { confirmAction } from '@/modules/friends/actions';
import { Avatar, Card, Icon, ListItem, Screen, useFocusData, useTheme } from '@/core/ui';
import { getAppVersion } from '@/core/utils/appInfo';

async function loadBackupSummary(): Promise<string> {
  if (!(await hasMasterKey())) return 'Pas encore de phrase de passe';
  const { lastAt, lastError } = readBackupState();
  if (lastError) return `Dernier essai raté : ${lastError}`;
  if (lastAt) return `Dernière sauvegarde : ${backupDateLabel(lastAt)}`;
  return authConfigured ? 'Aucune sauvegarde pour l’instant' : 'Export par fichier (mode local)';
}

export default function SettingsScreen() {
  const theme = useTheme();
  const { settings, biometricAvailable, setEnabled, setDelay } = useLock();
  const [busy, setBusy] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const { sqlite } = useDatabase();
  const { account, signOut } = useAuth();
  const accountName = account.name ?? account.email ?? 'Mode local';
  const accountInitials = accountName
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  const [migrations, setMigrations] = useState<number | null>(null);
  const { data: backup } = useFocusData(loadBackupSummary);

  useEffect(() => {
    countAppliedMigrations(sqlite).then(setMigrations, () => setMigrations(null));
  }, [sqlite]);

  // Appelé directement depuis le tap : Safari exige un geste utilisateur pour WebAuthn.
  async function run(action: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    setBusy(true);
    setLockError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) setLockError(result.message);
  }

  const footer =
    lockError ??
    (biometricAvailable === false
      ? 'Aucun Face ID / Touch ID disponible dans ce navigateur : le verrou ne peut pas être activé.'
      : 'Face ID via une passkey, avec le code de l’appareil en secours. C’est un verrou d’accès ; le chiffrement des données sensibles et des sauvegardes vient de la phrase de passe (Sauvegarde).');

  return (
    <Screen title="Réglages">
      <Card
        title="Compte"
        accent="coral"
        flush
        footer={
          authConfigured
            ? 'Tes données restent sur cet appareil, séparées de celles des autres comptes.'
            : 'Supabase n’est pas configuré : pas de compte, données de ce navigateur.'
        }
      >
        <ListItem
          title={accountName}
          subtitle={account.name && account.email ? account.email : undefined}
          left={<Avatar initials={accountInitials || '?'} colorKey={account.id} size={40} />}
        />
        <ListItem
          title="Se déconnecter"
          destructive
          last
          onPress={() => {
            if (confirmAction('Se déconnecter ? Tes données restent sur cet appareil.')) {
              void signOut();
            }
          }}
        />
      </Card>

      <Card title="Sécurité" accent="lavender" flush footer={footer}>
        <ListItem
          title="Verrouillage"
          last={!settings.enabled}
          right={
            <Switch
              value={settings.enabled}
              disabled={busy || biometricAvailable !== true}
              onValueChange={(enabled) => void run(() => setEnabled(enabled))}
              trackColor={{ false: theme.colors.border, true: theme.accents.lavender.strong }}
            />
          }
        />
        {settings.enabled
          ? LOCK_DELAY_OPTIONS.map((option, i) => (
              <ListItem
                key={option.value}
                title={option.label}
                subtitle={i === 0 ? 'Délai avant reverrouillage' : undefined}
                last={i === LOCK_DELAY_OPTIONS.length - 1}
                onPress={
                  busy || option.value === settings.delayMs
                    ? undefined
                    : () => void run(() => setDelay(option.value))
                }
                right={
                  option.value === settings.delayMs ? (
                    <Icon name="check" size={15} color={theme.colors.primary} />
                  ) : null
                }
              />
            ))
          : null}
      </Card>

      <Card title="Sauvegarde" accent="mint" flush>
        <ListItem
          title="Sauvegarde chiffrée"
          subtitle={backup}
          left={<Icon name="cloud_upload" size={20} color={theme.accents.mint.strong} />}
          onPress={() => router.push('/backup')}
          last
        />
      </Card>

      <NotificationsCard />

      <Card
        title="À propos"
        accent="mint"
        flush
        footer="Villes : GeoNames (geonames.org), licence CC BY 4.0, embarquées dans l’appli."
      >
        <ListItem title="Version" right={getAppVersion()} />
        <ListItem
          title="Migrations appliquées"
          right={migrations === null ? '…' : String(migrations)}
        />
        <ListItem title="Outils de debug" onPress={() => router.push('/debug')} last />
      </Card>
    </Screen>
  );
}
