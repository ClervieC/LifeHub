import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';

import { useDatabase } from '../db/DbProvider';
import { Button, Card, ListItem, TextField, useTheme } from '../ui';
import { disablePush, enablePush, getPushState, type PushState } from './push';
import { syncNotifications } from './sync';

const STATE_TEXT: Record<PushState, string> = {
  unavailable:
    'Indisponible ici (service worker absent en local, ou clé VAPID non configurée sur le serveur).',
  unsupported: 'Ce navigateur ne gère pas les notifications push.',
  install:
    'Sur iPhone : ajoute Life Hub à l’écran d’accueil (Partager → Sur l’écran d’accueil), puis ouvre-la depuis l’icône.',
  denied: 'Notifications bloquées : autorise-les dans les réglages de l’iPhone pour Life Hub.',
  off: 'Au plus 2 rappels par jour : le matin et en fin d’après-midi. Le serveur ne voit que du texte chiffré.',
  on: 'Au plus 2 rappels par jour : le matin et en fin d’après-midi. Le serveur ne voit que du texte chiffré.',
};

/** Section « Notifications » des réglages. */
export function NotificationsCard() {
  const theme = useTheme();
  const { db } = useDatabase();
  const [state, setState] = useState<PushState | null>(null);
  const [code, setCode] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    getPushState().then(setState, () => setState('unavailable'));
  }, []);
  useEffect(refresh, [refresh]);

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result) setMessage(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
      refresh();
    }
  }

  // Appelé depuis le tap : iOS exige un geste pour demander la permission.
  const enable = () =>
    run(async () => {
      await enablePush(code.trim());
      setAsking(false);
      setCode('');
      const stored = await syncNotifications(db);
      return `Notifications activées (${stored ?? 0} créneau(x) programmé(s)).`;
    });

  const canToggle = state === 'on' || state === 'off';

  return (
    <Card title="Notifications" flush footer={message ?? (state ? STATE_TEXT[state] : undefined)}>
      <ListItem
        title="Rappels"
        last={!asking}
        right={
          <Switch
            value={state === 'on' || asking}
            disabled={busy || !canToggle}
            onValueChange={(on) => {
              if (on) setAsking(true);
              else if (asking) setAsking(false);
              else void run(async () => (await disablePush(), 'Notifications désactivées.'));
            }}
            trackColor={{ true: theme.colors.primary }}
          />
        }
      />
      {asking ? (
        <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
          <TextField
            label="Code d’inscription"
            value={code}
            onChangeText={setCode}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            hint="Le code défini dans LIFEHUB_ENROLL_CODE sur Vercel."
          />
          <Button label="Activer" onPress={enable} loading={busy} disabled={!code.trim()} />
        </View>
      ) : null}
    </Card>
  );
}
