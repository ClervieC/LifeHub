import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text } from 'react-native';

import { deviceTimeZone, todayIn } from '../../../core/dates/local';
import { useDatabase } from '../../../core/db';
import { scheduleSync } from '../../../core/notifications';
import { Avatar, Button, Card, EmptyState, ListItem, Screen, useTheme } from '../../../core/ui';
import { catchUp, frequencyLabel, sinceLabel, type CatchUpEntry } from '../distance';
import { useFocusData, useNow } from '../hooks';
import { displayName, initials, type FriendSummary } from '../model';
import { isCatchUpReminderOn, listFriends, logInteraction, setCatchUpReminder } from '../queries';

/** « Ça fait longtemps » : les amis à qui donner des nouvelles, selon la fréquence voulue. */
export function CatchUpScreen() {
  const theme = useTheme();
  const { db } = useDatabase();
  const load = useCallback(
    async () => ({ friends: await listFriends(db), reminder: await isCatchUpReminderOn(db) }),
    [db],
  );
  const { data, error, reload } = useFocusData(load);
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow(60_000);
  const today = todayIn(deviceTimeZone(), now);

  const friends = data?.friends ?? [];
  const { late, onTrack } = catchUp(friends, today);
  const untracked = friends.length - late.length - onTrack.length;

  async function contacted(id: string) {
    setBusy(id);
    try {
      await logInteraction(db, id, 'message', today);
      reload();
    } finally {
      setBusy(null);
    }
  }

  async function toggleReminder(enabled: boolean) {
    await setCatchUpReminder(db, enabled);
    scheduleSync(db);
    reload();
  }

  const row = (e: CatchUpEntry<FriendSummary>, i: number, all: unknown[]) => {
    const f = e.friend;
    const status =
      e.daysSince === null
        ? 'Jamais noté'
        : `Nouvelles ${sinceLabel(e.daysSince)}${
            e.overdueBy === 0
              ? ' · à faire aujourd’hui'
              : e.overdueBy !== null && e.overdueBy < 0
                ? ` · prochaine dans ${-e.overdueBy} j`
                : ''
          }`;
    return (
      <ListItem
        key={f.id}
        title={displayName(f)}
        subtitle={`${status} · ${frequencyLabel(e.everyDays)}`}
        left={
          <Avatar uri={f.photoUri} initials={initials(f)} colorKey={displayName(f)} size={36} />
        }
        right={
          <Button
            label="Contacté"
            size="sm"
            variant="secondary"
            loading={busy === f.id}
            onPress={() => void contacted(f.id)}
          />
        }
        onPress={() => router.push({ pathname: '/friends/[id]', params: { id: f.id } })}
        last={i === all.length - 1}
      />
    );
  };

  return (
    <Screen title="Ça fait longtemps" onBack={() => router.back()}>
      {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}

      <Card
        flush
        footer="Notification neutre, sans aucun nom. Les notifications s’activent dans Réglages."
      >
        <ListItem
          title="Rappel le dimanche"
          subtitle="En fin d’après-midi, pour penser à donner des nouvelles."
          right={
            <Switch
              value={data?.reminder ?? false}
              onValueChange={(v) => void toggleReminder(v)}
              disabled={!data}
            />
          }
          last
        />
      </Card>

      {data && late.length === 0 && onTrack.length === 0 ? (
        <EmptyState
          icon="hourglass_empty"
          accent="coral"
          title="Personne n’est suivi"
          message="Sur la fiche d’un ami, choisis « Donner des nouvelles tous les… » pour qu’il apparaisse ici."
        />
      ) : null}

      {late.length > 0 ? (
        <Card title={`À recontacter (${late.length})`} accent="coral" flush>
          {late.map(row)}
        </Card>
      ) : data && onTrack.length > 0 ? (
        <Text style={[theme.typography.body, { color: theme.colors.success }]}>
          Tout le monde a eu de tes nouvelles. 🎉
        </Text>
      ) : null}

      {onTrack.length > 0 ? (
        <Card title="À jour" accent="coral" flush>
          {onTrack.map(row)}
        </Card>
      ) : null}

      {data && untracked > 0 && late.length + onTrack.length > 0 ? (
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
          {untracked} ami{untracked > 1 ? 's' : ''} sans fréquence, non suivi
          {untracked > 1 ? 's' : ''}.
        </Text>
      ) : null}
    </Screen>
  );
}
