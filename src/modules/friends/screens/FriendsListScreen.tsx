import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { deviceTimeZone, todayIn } from '../../../core/dates/local';
import { useDatabase } from '../../../core/db';
import {
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  ListItem,
  Screen,
  SearchBar,
  useTheme,
} from '../../../core/ui';
import { countryName } from '../cities';
import { catchUp } from '../distance';
import { useFocusData, useNow } from '../hooks';
import {
  daysUntilBirthday,
  displayName,
  facetValues,
  filterFriends,
  initials,
  type FriendFilters,
  type FriendSummary,
} from '../model';
import { listFriends } from '../queries';
import { localClock } from '../time';

type Facet = 'group' | 'country' | 'tag';

const FACET_ACCENTS = { group: 'coral', country: 'mint', tag: 'lavender' } as const;

export function FriendsListScreen() {
  const theme = useTheme();
  const { db } = useDatabase();
  const load = useCallback(() => listFriends(db), [db]);
  const { data: friends, error } = useFocusData(load);
  const [filters, setFilters] = useState<FriendFilters>({
    query: '',
    group: null,
    country: null,
    tag: null,
  });
  const now = useNow();
  const here = deviceTimeZone();
  const today = todayIn(here, now);

  const facets = useMemo(() => {
    const list = friends ?? [];
    return {
      group: facetValues(list.flatMap((f) => f.groups)),
      country: facetValues(list.map((f) => f.country)),
      tag: facetValues(list.flatMap((f) => f.tags)),
    };
  }, [friends]);

  const visible = useMemo(
    () => filterFriends(friends ?? [], filters, countryName),
    [friends, filters],
  );

  const lateCount = useMemo(() => catchUp(friends ?? [], today).late.length, [friends, today]);

  const toggle = (facet: Facet, value: string) =>
    setFilters((f) => ({ ...f, [facet]: f[facet] === value ? null : value }));

  const actions = (
    <>
      <Button
        label="Importer"
        size="sm"
        variant="ghost"
        onPress={() => router.push('/friends/import')}
      />
      <Button label="Ajouter" size="sm" onPress={() => router.push('/friends/new')} />
    </>
  );

  if (friends && friends.length === 0) {
    return (
      <Screen title="Amis" actions={actions}>
        <EmptyState
          icon="group"
          accent="coral"
          title="Aucun ami pour l’instant"
          message="Ajoute une fiche, ou importe des contacts depuis un fichier .vcf."
          action={{ label: 'Ajouter un ami', onPress: () => router.push('/friends/new') }}
        />
      </Screen>
    );
  }

  const chipRow = (facet: Facet, values: string[], label: (v: string) => string) =>
    values.length > 0 ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.spacing.xs }}
      >
        {values.map((v) => (
          <Chip
            key={v}
            label={label(v)}
            selected={filters[facet] === v}
            accent={FACET_ACCENTS[facet]}
            onPress={() => toggle(facet, v)}
          />
        ))}
      </ScrollView>
    ) : null;

  return (
    <Screen title="Amis" actions={actions}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.spacing.xs }}
      >
        <Chip label="Carte" icon="map" accent="coral" onPress={() => router.push('/friends/map')} />
        <Chip
          label="Heures du monde"
          icon="schedule"
          accent="coral"
          onPress={() => router.push('/friends/clocks')}
        />
        <Chip
          label={lateCount > 0 ? `Ça fait longtemps (${lateCount})` : 'Ça fait longtemps'}
          icon="hourglass_bottom"
          accent="coral"
          onPress={() => router.push('/friends/catch-up')}
        />
      </ScrollView>

      <View style={{ gap: theme.spacing.sm }}>
        <SearchBar
          value={filters.query}
          onChangeText={(query) => setFilters((f) => ({ ...f, query }))}
          placeholder="Nom, ville, pays, groupe…"
        />
        {chipRow('group', facets.group, (v) => v)}
        {chipRow('country', facets.country, countryName)}
        {chipRow('tag', facets.tag, (v) => `#${v}`)}
      </View>

      {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}

      {friends ? (
        <Card flush accent="coral" title={`${visible.length} ami${visible.length > 1 ? 's' : ''}`}>
          {visible.length === 0 ? <ListItem title="Personne ne correspond." last /> : null}
          {visible.map((f, i) => (
            <FriendRow
              key={f.id}
              friend={f}
              today={today}
              now={now}
              here={here}
              last={i === visible.length - 1}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

function FriendRow({
  friend,
  today,
  now,
  here,
  last,
}: {
  friend: FriendSummary;
  today: string;
  now: Date;
  here: string;
  last: boolean;
}) {
  const place = [friend.city, friend.country ? countryName(friend.country) : null]
    .filter(Boolean)
    .join(', ');
  const soon = friend.birthday ? daysUntilBirthday(friend.birthday, today) : null;
  const clock =
    friend.timezone && friend.timezone !== here ? localClock(friend.timezone, here, now) : null;
  const subtitle = [
    friend.nickname,
    clock ? `${place} (${clock.time})` : place,
    soon === 0 ? '🎂 aujourd’hui' : soon !== null && soon <= 30 ? `🎂 dans ${soon} j` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ListItem
      title={displayName(friend)}
      subtitle={subtitle || undefined}
      left={
        <Avatar
          uri={friend.photoUri}
          initials={initials(friend)}
          colorKey={displayName(friend)}
          size={38}
        />
      }
      onPress={() => router.push({ pathname: '/friends/[id]', params: { id: friend.id } })}
      last={last}
    />
  );
}
