import { useCallback, useEffect, useState } from 'react';
import { Switch } from 'react-native';

import { useDatabase } from '../db/DbProvider';
import { Card, ListItem, useTheme } from '../ui';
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

  const enable = () =>
    run(async () => {
      await enablePush();
      const stored = await syncNotifications(db);
      return `Notifications activées (${stored ?? 0} créneau(x) programmé(s)).`;
    });

  const canToggle = state === 'on' || state === 'off';

  return (
    <Card
      title="Notifications"
      accent="yellow"
      flush
      footer={message ?? (state ? STATE_TEXT[state] : undefined)}
    >
      <ListItem
        title="Rappels"
        last
        right={
          <Switch
            value={state === 'on'}
            disabled={busy || !canToggle}
            // Depuis le tap : iOS exige un geste pour demander la permission.
            onValueChange={(on) =>
              void (on
                ? enable()
                : run(async () => (await disablePush(), 'Notifications désactivées.')))
            }
            trackColor={{ false: theme.colors.border, true: theme.accents.yellow.strong }}
          />
        }
      />
    </Card>
  );
}
