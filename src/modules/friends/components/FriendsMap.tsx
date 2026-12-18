/**
 * Carte des amis : fond du monde en SVG (embarqué, hors ligne) + pins groupés.
 *
 * Les pins sont des View posées par-dessus le SVG (et non des éléments SVG) : on réutilise
 * Avatar, les Pressable et l'accessibilité de React Native, et leur taille reste fixe au zoom.
 * Déplacement : glisser (souris ou doigt). Zoom : molette (web), pincement, boutons.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type HostInstance,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Avatar, Icon, useTheme, type IconName } from '../../../core/ui';
import {
  circlePath,
  clampViewport,
  clusterPoints,
  fitPoints,
  pixelsPerUnit,
  project,
  toScreen,
  viewBox,
  WORLD_VIEW,
  zoomAround,
  type Cluster,
  type LatLng,
  type Point,
  type Viewport,
} from '../geo';
import { displayName, initials, type FriendSummary } from '../model';
import { loadWorld, type WorldMap } from '../world';

const PIN = 36;
/** Deux pins plus proches que ça à l'écran sont regroupés. */
const CLUSTER_RADIUS = PIN * 0.9;

export interface MapFocus {
  /** Change à chaque demande de recentrage (même points = même clé = pas de saut). */
  key: string;
  points: Point[];
  /** Zoom max du cadrage (12 par défaut, plus pour un cercle de quelques km). */
  maxZoom?: number;
}

interface FriendsMapProps {
  friends: readonly FriendSummary[];
  height: number;
  /** Ids du groupe sélectionné (mis en évidence). */
  selected: readonly string[] | null;
  onSelect: (friends: FriendSummary[] | null) => void;
  /** Zone « Qui est près de… ». */
  circle?: { center: LatLng; km: number } | null;
  focus?: MapFocus | null;
}

type Size = { width: number; height: number };

export function FriendsMap({
  friends,
  height,
  selected,
  onSelect,
  circle,
  focus,
}: FriendsMapProps) {
  const theme = useTheme();
  const [world, setWorld] = useState<WorldMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height });
  const [view, setView] = useState<Viewport>(WORLD_VIEW);

  useEffect(() => {
    let active = true;
    loadWorld().then(
      (w) => active && setWorld(w),
      (e: unknown) => active && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      active = false;
    };
  }, []);

  const located = useMemo(
    () =>
      friends.flatMap((f) =>
        f.latitude === null || f.longitude === null
          ? []
          : [{ friend: f, point: project(f.latitude, f.longitude) }],
      ),
    [friends],
  );

  // Cadrage initial sur tous les amis, puis à chaque demande de recentrage.
  const fittedFor = useRef<string | null>(null);
  useEffect(() => {
    if (size.width === 0) return;
    const key = focus?.key ?? `all:${located.length}`;
    if (fittedFor.current === key) return;
    fittedFor.current = key;
    setView(
      focus
        ? fitPoints(focus.points, size, 32, focus.maxZoom)
        : fitPoints(
            located.map((l) => l.point),
            size,
          ),
    );
  }, [focus, located, size]);

  // Vue affichée : toujours valide pour la taille actuelle (rotation, fenêtre redimensionnée).
  const shown = useMemo(() => (size.width > 0 ? clampViewport(view, size) : view), [view, size]);

  // État du geste en cours (lu et écrit uniquement dans les gestionnaires d'événements).
  const gesture = useRef({
    start: WORLD_VIEW,
    x: 0,
    y: 0,
    pinch: null as number | null,
  });

  const pinchDistance = (e: GestureResponderEvent) => {
    const touches = e.nativeEvent.touches;
    if (!touches || touches.length < 2) return null;
    const [a, b] = touches as unknown as [
      { pageX: number; pageY: number },
      { pageX: number; pageY: number },
    ];
    return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
  };

  // Système « responder » de React Native (souris et doigt, web compris).
  const responder = {
    // Un simple tap reste aux pins ; on ne prend la main qu'après quelques pixels.
    onMoveShouldSetResponderCapture: (e: GestureResponderEvent) => {
      const g = gesture.current;
      return (
        pinchDistance(e) !== null ||
        Math.abs(e.nativeEvent.pageX - g.x) + Math.abs(e.nativeEvent.pageY - g.y) > 4
      );
    },
    onStartShouldSetResponderCapture: (e: GestureResponderEvent) => {
      // Mémorise le point de départ sans prendre la main (le tap peut viser un pin).
      gesture.current = {
        start: shown,
        x: e.nativeEvent.pageX,
        y: e.nativeEvent.pageY,
        pinch: null,
      };
      return false;
    },
    onResponderGrant: (e: GestureResponderEvent) => {
      gesture.current = {
        ...gesture.current,
        start: shown,
        pinch: pinchDistance(e),
      };
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const g = gesture.current;
      const dist = pinchDistance(e);
      if (dist !== null) {
        if (g.pinch === null) {
          gesture.current = { ...g, start: shown, pinch: dist };
          return;
        }
        setView(
          zoomAround(g.start, dist / g.pinch, { x: size.width / 2, y: size.height / 2 }, size),
        );
        return;
      }
      if (g.pinch !== null) return; // fin de pincement : on ne saute pas
      const k = pixelsPerUnit(size.width, g.start.zoom);
      setView(
        clampViewport(
          {
            zoom: g.start.zoom,
            center: {
              x: g.start.center.x - (e.nativeEvent.pageX - g.x) / k,
              y: g.start.center.y - (e.nativeEvent.pageY - g.y) / k,
            },
          },
          size,
        ),
      );
    },
    onResponderTerminationRequest: () => false,
  };

  // Taille lue par l'écouteur de molette (DOM), mise à jour après chaque rendu.
  const sizeRef = useRef(size);
  useEffect(() => {
    sizeRef.current = size;
  }, [size]);

  // Molette (web uniquement) : zoom autour du curseur, sans faire défiler la page.
  const container = useRef<HostInstance>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = container.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0025);
      setView((v) =>
        zoomAround(
          v,
          factor,
          { x: e.clientX - rect.left, y: e.clientY - rect.top },
          sizeRef.current,
        ),
      );
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [world]);

  const clusters = useMemo<Cluster<FriendSummary>[]>(() => {
    if (size.width === 0) return [];
    const onScreen = located
      .map((l) => ({ item: l.friend, ...toScreen(l.point, shown, size) }))
      .filter((p) => p.x > -PIN && p.y > -PIN && p.x < size.width + PIN && p.y < size.height + PIN);
    return clusterPoints(onScreen, CLUSTER_RADIUS);
  }, [located, shown, size]);

  const circleD = useMemo(() => (circle ? circlePath(circle.center, circle.km) : null), [circle]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    setSize((prev) => (prev.width === width && prev.height === h ? prev : { width, height: h }));
  };

  const zoomBy = (factor: number) =>
    setView(zoomAround(shown, factor, { x: size.width / 2, y: size.height / 2 }, size));

  const selectedSet = new Set(selected ?? []);
  const k = size.width ? pixelsPerUnit(size.width, shown.zoom) : 1;

  return (
    <View
      ref={container}
      onLayout={onLayout}
      style={[
        styles.map,
        {
          height,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.md,
        },
        Platform.OS === 'web' ? ({ cursor: 'grab', userSelect: 'none' } as object) : null,
      ]}
      {...responder}
      accessibilityLabel={`Carte : ${located.length} ami(s) placés`}
    >
      {world && size.width > 0 ? (
        <Svg
          width={size.width}
          height={size.height}
          viewBox={viewBox(shown, size)}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          {world.countries.map((c) => (
            <Path
              key={c.name + c.d.length}
              d={c.d}
              fill={theme.colors.surfaceAlt}
              stroke={theme.colors.border}
              strokeWidth={0.8 / k}
              strokeLinejoin="round"
            />
          ))}
          {circleD ? (
            <Path
              d={circleD}
              fill={theme.accents.coral.soft}
              fillOpacity={0.55}
              stroke={theme.accents.coral.strong}
              strokeWidth={1.5 / k}
            />
          ) : null}
        </Svg>
      ) : null}

      {error ? (
        <Text style={[theme.typography.caption, styles.error, { color: theme.colors.danger }]}>
          {error}
        </Text>
      ) : null}

      {clusters.map((c) => {
        const first = c.items[0]!;
        const isSelected = c.items.some((f) => selectedSet.has(f.id));
        const label =
          c.items.length === 1
            ? displayName(first)
            : `${c.items.length} amis : ${c.items.map((f) => f.firstName).join(', ')}`;
        return (
          <Pressable
            key={c.items.map((f) => f.id).join('|')}
            onPress={() => onSelect(c.items)}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={[
              styles.pin,
              {
                left: c.x - PIN / 2,
                top: c.y - PIN / 2,
                borderColor: isSelected ? theme.accents.coral.strong : theme.colors.surface,
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <Avatar
              uri={first.photoUri}
              initials={initials(first)}
              colorKey={displayName(first)}
              size={PIN - 4}
            />
            {c.items.length > 1 ? (
              <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
                <Text style={[styles.badgeText, { color: theme.colors.textInverse }]}>
                  {c.items.length}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}

      <View style={[styles.controls, { gap: theme.spacing.xs }]}>
        <MapButton icon="add" label="Zoomer" onPress={() => zoomBy(2)} />
        <MapButton icon="remove" label="Dézoomer" onPress={() => zoomBy(0.5)} />
        <MapButton
          icon="fit_screen"
          label="Voir tout le monde"
          onPress={() => {
            onSelect(null);
            setView(
              fitPoints(
                located.map((l) => l.point),
                size,
              ),
            );
          }}
        />
      </View>
    </View>
  );
}

function MapButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.control,
        {
          backgroundColor: pressed ? theme.colors.surfaceAlt : theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.sm,
        },
      ]}
    >
      <Icon name={icon} size={20} color={theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  map: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  pin: {
    position: 'absolute',
    width: PIN,
    height: PIN,
    borderRadius: PIN / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  // En bas à gauche : le Pacifique sud, rarement couvert de pins (le Japon est en haut à droite).
  controls: { position: 'absolute', left: 8, bottom: 8 },
  control: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  error: { position: 'absolute', left: 12, bottom: 12 },
});
