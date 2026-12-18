import { router } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { deviceTimeZone } from '../../../core/dates/local';
import { useDatabase } from '../../../core/db';
import {
  Avatar,
  Card,
  Chip,
  DISPLAY_FONT,
  EmptyState,
  ListItem,
  Screen,
  useTheme,
} from '../../../core/ui';
import {
  CALL_WINDOW,
  callStatus,
  formatDuration,
  groupByLocalTime,
  type ZoneGroup,
} from '../distance';
import { useFocusData, useNow } from '../hooks';
import { displayName, initials, type FriendSummary } from '../model';
import { listFriends } from '../queries';
import { localClock } from '../time';

/** Heures du monde : l'heure de chacun et qui on peut appeler maintenant (9h–22h chez lui). */
export function FriendsClocksScreen() {
  const theme = useTheme();
  const { db } = useDatabase();
  const load = useCallback(() => listFriends(db), [db]);
  const { data: friends, error } = useFocusData(load);
  const now = useNow(30_000);
  const here = deviceTimeZone();

  const groups = useMemo(() => groupByLocalTime(friends ?? [], now), [friends, now]);
  const good = groups.filter((g) => g.status.good);
  const later = groups
    .filter((g) => !g.status.good)
    .sort((a, b) => a.status.minutesUntilGood - b.status.minutesUntilGood);
  const withoutCity = (friends ?? []).filter((f) => !f.timezone).length;
  const mine = callStatus(here, now);

  if (friends && groups.length === 0) {
    return (
      <Screen title="Heures du monde" onBack={() => router.back()}>
        <EmptyState
          icon="schedule"
          accent="coral"
          title="Aucun fuseau connu"
          message="Renseigne la ville de tes amis pour voir leur heure locale."
        />
      </Screen>
    );
  }

  const section = (title: string, list: ZoneGroup<FriendSummary>[]) =>
    list.length > 0 ? (
      <View style={{ gap: theme.spacing.md }}>
        <Text style={[theme.typography.overline, { color: theme.accents.coral.strong }]}>
          {title}
        </Text>
        {list.map((g) => (
          <ZoneCard key={g.offsetMinutes} group={g} here={here} now={now} />
        ))}
      </View>
    ) : null;

  return (
    <Screen title="Heures du monde" onBack={() => router.back()}>
      <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>
        Ici il est {mine.time}. Bon moment pour appeler : entre {CALL_WINDOW.fromHour} h et{' '}
        {CALL_WINDOW.toHour} h, heure de l’ami.
      </Text>
      {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}
      {section('Bon moment maintenant', good)}
      {section('Plus tard', later)}
      {withoutCity > 0 ? (
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
          {withoutCity} ami{withoutCity > 1 ? 's' : ''} sans ville (heure inconnue).
        </Text>
      ) : null}
    </Screen>
  );
}

function ZoneCard({
  group,
  here,
  now,
}: {
  group: ZoneGroup<FriendSummary>;
  here: string;
  now: Date;
}) {
  const theme = useTheme();
  const clock = localClock(group.timeZone, here, now);
  const { status } = group;
  return (
    <Card flush>
      <View
        style={[
          styles.head,
          {
            padding: theme.spacing.md,
            gap: theme.spacing.md,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <Text style={[styles.time, { color: theme.colors.text, fontFamily: DISPLAY_FONT }]}>
          {status.time}
        </Text>
        <View style={[styles.flex, { gap: 2 }]}>
          <Text style={[theme.typography.body, { color: theme.colors.text }]} numberOfLines={2}>
            {group.cities.join(', ')}
          </Text>
          <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
            {clock.difference ? `${clock.difference} par rapport à ici` : 'Même heure qu’ici'}
            {clock.dayShift ? ` · ${clock.dayShift}` : ''}
          </Text>
        </View>
        <Chip
          label={status.good ? 'Bon moment' : `Dans ${formatDuration(status.minutesUntilGood)}`}
          icon={status.good ? 'call' : 'bedtime'}
          accent={status.good ? 'mint' : 'lavender'}
        />
      </View>
      {group.friends.map((f, i) => (
        <ListItem
          key={f.id}
          title={displayName(f)}
          subtitle={f.city ?? undefined}
          left={
            <Avatar uri={f.photoUri} initials={initials(f)} colorKey={displayName(f)} size={32} />
          }
          onPress={() => router.push({ pathname: '/friends/[id]', params: { id: f.id } })}
          last={i === group.friends.length - 1}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  time: { fontSize: 28, minWidth: 78 },
});
