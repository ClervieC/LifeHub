import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { deviceTimeZone } from '../../../core/dates/local';
import { getRow } from '../../../core/data/entities';
import { useDatabase } from '../../../core/db';
import { place as placeTable } from '../../../core/db/schema';
import {
  Avatar,
  Card,
  Chip,
  EmptyState,
  ListItem,
  Screen,
  useLayout,
  useTheme,
} from '../../../core/ui';
import { countryName } from '../cities';
import { CityField } from '../components/CityField';
import { FriendsMap, type MapFocus } from '../components/FriendsMap';
import { countryStats, DEFAULT_RADIUS_KM, formatKm, nearby, RADIUS_CHOICES_KM } from '../distance';
import { destination, MAX_ZOOM, project } from '../geo';
import { useFocusData, useNow } from '../hooks';
import { displayName, initials, type CityRef, type FriendSummary } from '../model';
import { listFriends } from '../queries';
import { localClock } from '../time';

/** « FR » → 🇫🇷 (indicateurs régionaux Unicode). */
function flag(code: string): string {
  return /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '';
}

const openFriend = (id: string) => router.push({ pathname: '/friends/[id]', params: { id } });

export function FriendsMapScreen() {
  const theme = useTheme();
  const { isWide } = useLayout();
  const { db } = useDatabase();
  const load = useCallback(() => listFriends(db), [db]);
  const { data: friends, error } = useFocusData(load);
  const [selected, setSelected] = useState<{ title: string; friends: FriendSummary[] } | null>(
    null,
  );
  const [near, setNear] = useState<CityRef | null>(null);
  const [radius, setRadius] = useState<number>(DEFAULT_RADIUS_KM);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const focusSeq = useRef(0);

  const list = useMemo(() => friends ?? [], [friends]);
  const unplaced = list.filter((f) => f.latitude === null || f.longitude === null).length;
  const stats = useMemo(() => countryStats(list), [list]);
  const center = useMemo(
    () =>
      near && near.latitude !== null && near.longitude !== null
        ? { latitude: near.latitude, longitude: near.longitude }
        : null,
    [near],
  );
  const around = useMemo(
    () => (center ? nearby(list, center, radius) : []),
    [list, center, radius],
  );
  const closest = center && around.length === 0 ? nearby(list, center, Infinity)[0] : undefined;

  /** Cadre la carte sur le cercle « près de ». */
  const focusCircle = (city: CityRef | null, km: number) => {
    if (!city || city.latitude === null || city.longitude === null) return;
    const c = { latitude: city.latitude, longitude: city.longitude };
    setFocus({
      key: `near:${city.latitude},${city.longitude}:${km}`,
      maxZoom: MAX_ZOOM,
      points: [0, 90, 180, 270].map((b) => {
        const p = destination(c, b, km);
        return project(p.latitude, p.longitude);
      }),
    });
  };

  // Ouvert depuis la recherche globale (lieu) : « Qui est près de » ce lieu.
  const { place: placeParam } = useLocalSearchParams<{ place?: string }>();
  useEffect(() => {
    if (!placeParam) return;
    let active = true;
    void getRow(db, placeTable, placeParam).then((p) => {
      if (!active || !p || p.latitude === null || p.longitude === null) return;
      const city: CityRef = {
        name: p.name,
        country: p.country ?? '',
        latitude: p.latitude,
        longitude: p.longitude,
        timezone: p.timezone,
      };
      setNear(city);
      focusSeq.current += 1;
      setFocus({
        key: `place:${p.id}:${focusSeq.current}`,
        maxZoom: MAX_ZOOM,
        points: [0, 90, 180, 270].map((b) => {
          const d = destination(
            { latitude: p.latitude!, longitude: p.longitude! },
            b,
            DEFAULT_RADIUS_KM,
          );
          return project(d.latitude, d.longitude);
        }),
      });
    });
    return () => {
      active = false;
    };
  }, [db, placeParam]);

  const showCountry = (country: string) => {
    const inCountry = list.filter((f) => f.country === country);
    setSelected({ title: `${flag(country)} ${countryName(country)}`, friends: inCountry });
    // Clé nouvelle à chaque tap : re-cadrer même si on retape le même pays.
    focusSeq.current += 1;
    setFocus({
      key: `country:${country}:${focusSeq.current}`,
      points: inCountry.flatMap((f) =>
        f.latitude === null || f.longitude === null ? [] : [project(f.latitude, f.longitude)],
      ),
    });
  };

  if (friends && friends.length === 0) {
    return (
      <Screen title="Carte" onBack={() => router.back()}>
        <EmptyState
          icon="map"
          accent="coral"
          title="Personne sur la carte"
          message="Ajoute des amis avec leur ville pour les voir ici."
        />
      </Screen>
    );
  }

  const selectionCard = selected ? (
    <Card
      title={selected.title}
      accent="coral"
      flush
      footer={selected.friends.length > 1 ? `${selected.friends.length} amis` : undefined}
    >
      <FriendRows friends={selected.friends} />
    </Card>
  ) : null;

  const nearCard = (
    <Card title="Qui est près de…" accent="coral">
      <View style={{ gap: theme.spacing.md }}>
        <CityField
          label="Ville"
          value={near}
          onChange={(city) => {
            setNear(city);
            focusCircle(city, radius);
            if (!city) setFocus(null);
          }}
        />
        <View style={[styles.wrap, { gap: theme.spacing.xs }]}>
          {RADIUS_CHOICES_KM.map((km) => (
            <Chip
              key={km}
              label={`${km} km`}
              selected={radius === km}
              onPress={() => {
                setRadius(km);
                focusCircle(near, km);
              }}
            />
          ))}
        </View>
        {center ? (
          around.length > 0 ? (
            <View style={{ marginHorizontal: -theme.spacing.md }}>
              {around.map(({ friend, km }, i) => (
                <ListItem
                  key={friend.id}
                  title={displayName(friend)}
                  subtitle={[friend.city, formatKm(km)].filter(Boolean).join(' · ')}
                  left={<FriendAvatar friend={friend} />}
                  onPress={() => openFriend(friend.id)}
                  last={i === around.length - 1}
                />
              ))}
            </View>
          ) : (
            <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>
              Personne à moins de {radius} km.
              {closest
                ? ` Le plus proche : ${displayName(closest.friend)} (${closest.friend.city}, ${formatKm(closest.km)}).`
                : ''}
            </Text>
          )
        ) : null}
      </View>
    </Card>
  );

  const statsCard =
    stats.length > 0 ? (
      <Card
        title={`${stats.length} pays`}
        accent="coral"
        flush
        footer={
          unplaced > 0
            ? `${unplaced} ami${unplaced > 1 ? 's' : ''} sans ville, absent${unplaced > 1 ? 's' : ''} de la carte.`
            : undefined
        }
      >
        {stats.map((s, i) => (
          <Pressable
            key={s.country}
            onPress={() => showCountry(s.country)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.statRow,
              {
                padding: theme.spacing.md,
                gap: theme.spacing.sm,
                backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent',
                borderBottomColor: theme.colors.border,
                borderBottomWidth: i === stats.length - 1 ? 0 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text style={styles.flag}>{flag(s.country)}</Text>
            <View style={[styles.flex, { gap: 4 }]}>
              <View style={styles.statHead}>
                <Text
                  style={[theme.typography.body, styles.flex, { color: theme.colors.text }]}
                  numberOfLines={1}
                >
                  {countryName(s.country)}
                </Text>
                <Text
                  style={[theme.typography.body, { color: theme.colors.text, fontWeight: '600' }]}
                >
                  {s.count}
                </Text>
              </View>
              <View style={[styles.bar, { backgroundColor: theme.colors.surfaceAlt }]}>
                <View
                  style={[
                    styles.bar,
                    {
                      width: `${(s.count / stats[0]!.count) * 100}%`,
                      backgroundColor: theme.accents.coral.strong,
                    },
                  ]}
                />
              </View>
              <Text
                style={[theme.typography.caption, { color: theme.colors.textMuted }]}
                numberOfLines={1}
              >
                {s.cities.join(', ')}
              </Text>
            </View>
          </Pressable>
        ))}
      </Card>
    ) : null;

  return (
    <Screen title="Carte" onBack={() => router.back()}>
      {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}
      <FriendsMap
        friends={list}
        height={isWide ? 460 : 320}
        selected={selected?.friends.map((f) => f.id) ?? null}
        onSelect={(group) =>
          setSelected(
            group
              ? {
                  title: [...new Set(group.map((f) => f.city).filter(Boolean))].join(', ') || 'Ici',
                  friends: group,
                }
              : null,
          )
        }
        circle={center ? { center, km: radius } : null}
        focus={focus}
      />
      {isWide ? (
        <View style={[styles.columns, { gap: theme.spacing.lg }]}>
          <View style={[styles.flex, { gap: theme.spacing.lg }]}>
            {selectionCard}
            {nearCard}
          </View>
          <View style={styles.flex}>{statsCard}</View>
        </View>
      ) : (
        <>
          {selectionCard}
          {nearCard}
          {statsCard}
        </>
      )}
    </Screen>
  );
}

function FriendAvatar({ friend }: { friend: FriendSummary }) {
  return (
    <Avatar
      uri={friend.photoUri}
      initials={initials(friend)}
      colorKey={displayName(friend)}
      size={34}
    />
  );
}

/** Mini-fiches : nom, ville, heure locale. */
function FriendRows({ friends }: { friends: readonly FriendSummary[] }) {
  const now = useNow();
  const here = deviceTimeZone();
  return (
    <>
      {friends.map((f, i) => {
        const clock = f.timezone ? localClock(f.timezone, here, now) : null;
        return (
          <ListItem
            key={f.id}
            title={displayName(f)}
            subtitle={[
              f.city,
              clock ? `${clock.time}${clock.difference ? ` (${clock.difference})` : ''}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            left={<FriendAvatar friend={f} />}
            onPress={() => openFriend(f.id)}
            last={i === friends.length - 1}
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  statRow: { flexDirection: 'row', alignItems: 'center' },
  statHead: { flexDirection: 'row', alignItems: 'center' },
  flag: { fontSize: 22 },
  bar: { height: 6, borderRadius: 3 },
});
