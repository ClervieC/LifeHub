/**
 * Géométrie de la carte des amis, sans aucun service tiers.
 *
 * - Projection Equal Earth (Šavrič, Patterson, Jenny 2018) : surfaces respectées,
 *   rendu agréable du monde entier. Le fond de carte (public/data/world-v1.json) est
 *   pré-projeté avec CETTE fonction par scripts/build-world.mjs : les pins tombent pile.
 * - Distances à vol d'oiseau (haversine), cercle de rayon donné, regroupement des pins.
 *
 * Ce fichier n'importe rien : Node l'exécute tel quel depuis le script de génération.
 */

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------
// Projection

const A1 = 1.340264;
const A2 = -0.081106;
const A3 = 0.000893;
const A4 = 0.003796;
const M = Math.sqrt(3) / 2;
/** Demi-largeur et demi-hauteur du monde en unités Equal Earth brutes. */
const RAW_X = Math.PI / (M * A1);
const RAW_Y = (() => {
  const theta = Math.PI / 3; // asin(M · sin 90°)
  const t2 = theta * theta;
  const t6 = t2 * t2 * t2;
  return theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
})();

/** Largeur du monde en unités de carte (le viewBox du SVG). */
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = Math.round((MAP_WIDTH * RAW_Y) / RAW_X);
const SCALE = MAP_WIDTH / (2 * RAW_X);

/** Latitude/longitude (degrés) → coordonnées de carte (0..MAP_WIDTH, 0..MAP_HEIGHT, y vers le bas). */
export function project(latitude: number, longitude: number): Point {
  const lambda = (longitude * Math.PI) / 180;
  const phi = (Math.max(-90, Math.min(90, latitude)) * Math.PI) / 180;
  const theta = Math.asin(M * Math.sin(phi));
  const t2 = theta * theta;
  const t6 = t2 * t2 * t2;
  const x = (lambda * Math.cos(theta)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return { x: (x + RAW_X) * SCALE, y: (RAW_Y - y) * SCALE };
}

// ---------------------------------------------------------------------------
// Distances

const EARTH_RADIUS_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Distance à vol d'oiseau en km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Point atteint en partant de `from` vers `bearing` (degrés, 0 = nord) sur `km`. */
export function destination(from: LatLng, bearing: number, km: number): LatLng {
  const d = km / EARTH_RADIUS_KM;
  const phi1 = rad(from.latitude);
  const lambda1 = rad(from.longitude);
  const b = rad(bearing);
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(d) + Math.cos(phi1) * Math.sin(d) * Math.cos(b));
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(phi1),
      Math.cos(d) - Math.sin(phi1) * Math.sin(phi2),
    );
  return { latitude: deg(phi2), longitude: ((deg(lambda2) + 540) % 360) - 180 };
}

/**
 * Contour d'un cercle de `km` autour de `center`, projeté (chemin SVG).
 * Sur la carte ce n'est pas un rond parfait : c'est la vraie zone à cette distance.
 */
export function circlePath(center: LatLng, km: number, steps = 72): string {
  const parts: string[] = [];
  let previous: LatLng | null = null;
  for (let i = 0; i <= steps; i++) {
    const p = destination(center, (i * 360) / steps, km);
    const { x, y } = project(p.latitude, p.longitude);
    // Passage de l'antiméridien : on lève le crayon plutôt que de traverser la carte.
    const jump = previous !== null && Math.abs(p.longitude - previous.longitude) > 180;
    parts.push(`${i === 0 || jump ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    previous = p;
  }
  return parts.join('');
}

// ---------------------------------------------------------------------------
// Vue (zoom + déplacement)

export interface Viewport {
  /** Centre de la vue, en unités de carte. */
  center: Point;
  /** 1 = tout le monde en largeur. */
  zoom: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 40;

export const WORLD_VIEW: Viewport = {
  center: { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 },
  zoom: 1,
};

/** Pixels par unité de carte pour un conteneur de `width` px. */
export function pixelsPerUnit(width: number, zoom: number): number {
  return (width / MAP_WIDTH) * zoom;
}

/** Garde le zoom dans ses bornes et la carte dans le cadre. */
export function clampViewport(view: Viewport, size: { width: number; height: number }): Viewport {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom));
  const k = pixelsPerUnit(size.width, zoom);
  const halfW = size.width / 2 / k;
  const halfH = size.height / 2 / k;
  const clamp = (v: number, half: number, max: number) =>
    half * 2 >= max ? max / 2 : Math.min(max - half, Math.max(half, v));
  return {
    zoom,
    center: {
      x: clamp(view.center.x, halfW, MAP_WIDTH),
      y: clamp(view.center.y, halfH, MAP_HEIGHT),
    },
  };
}

/** Coordonnées de carte → pixels dans le conteneur. */
export function toScreen(p: Point, view: Viewport, size: { width: number; height: number }): Point {
  const k = pixelsPerUnit(size.width, view.zoom);
  return {
    x: (p.x - view.center.x) * k + size.width / 2,
    y: (p.y - view.center.y) * k + size.height / 2,
  };
}

/**
 * Zoom d'un facteur en gardant fixe le point de carte situé sous `anchor` (px dans le
 * conteneur) : molette, pincement, ou boutons (ancre au centre).
 */
export function zoomAround(
  view: Viewport,
  factor: number,
  anchor: Point,
  size: { width: number; height: number },
): Viewport {
  const k1 = pixelsPerUnit(size.width, view.zoom);
  const target = clampViewport({ ...view, zoom: view.zoom * factor }, size).zoom;
  const k2 = pixelsPerUnit(size.width, target);
  const dx = anchor.x - size.width / 2;
  const dy = anchor.y - size.height / 2;
  // Point de carte sous l'ancre, qui doit y rester après le zoom.
  const px = view.center.x + dx / k1;
  const py = view.center.y + dy / k1;
  return clampViewport({ zoom: target, center: { x: px - dx / k2, y: py - dy / k2 } }, size);
}

/** viewBox SVG correspondant à la vue. */
export function viewBox(view: Viewport, size: { width: number; height: number }): string {
  const k = pixelsPerUnit(size.width, view.zoom);
  const w = size.width / k;
  const h = size.height / k;
  return [view.center.x - w / 2, view.center.y - h / 2, w, h].map((v) => v.toFixed(2)).join(' ');
}

/** Vue qui englobe tous les points (avec une marge), ou le monde entier. */
export function fitPoints(
  points: readonly Point[],
  size: { width: number; height: number },
  paddingPx = 48,
  /** Une seule ville : on reste à un zoom « pays », pas au maximum. */
  maxZoom = 12,
): Viewport {
  if (points.length === 0 || size.width === 0) return WORLD_VIEW;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const usableW = Math.max(1, size.width - paddingPx * 2);
  const usableH = Math.max(1, size.height - paddingPx * 2);
  const base = pixelsPerUnit(size.width, 1);
  const zoomX = maxX > minX ? usableW / ((maxX - minX) * base) : MAX_ZOOM;
  const zoomY = maxY > minY ? usableH / ((maxY - minY) * base) : MAX_ZOOM;
  const zoom = Math.min(zoomX, zoomY, maxZoom);
  return clampViewport({ center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, zoom }, size);
}

// ---------------------------------------------------------------------------
// Regroupement des pins

export interface ClusterInput<T> {
  item: T;
  /** Position à l'écran (px). */
  x: number;
  y: number;
}

export interface Cluster<T> {
  /** Centre du groupe à l'écran (moyenne des membres). */
  x: number;
  y: number;
  items: T[];
}

/**
 * Regroupe les pins trop proches à l'écran (moins de `radiusPx`).
 * Glouton et déterministe : on part des points dans l'ordre donné, chacun absorbe
 * les points libres à portée. Suffisant pour quelques centaines d'amis.
 */
export function clusterPoints<T>(
  points: readonly ClusterInput<T>[],
  radiusPx: number,
): Cluster<T>[] {
  const taken = new Array<boolean>(points.length).fill(false);
  const clusters: Cluster<T>[] = [];
  const r2 = radiusPx * radiusPx;
  for (let i = 0; i < points.length; i++) {
    if (taken[i]) continue;
    const seed = points[i]!;
    const members: ClusterInput<T>[] = [seed];
    taken[i] = true;
    for (let j = i + 1; j < points.length; j++) {
      if (taken[j]) continue;
      const p = points[j]!;
      if ((p.x - seed.x) ** 2 + (p.y - seed.y) ** 2 <= r2) {
        members.push(p);
        taken[j] = true;
      }
    }
    clusters.push({
      x: members.reduce((s, m) => s + m.x, 0) / members.length,
      y: members.reduce((s, m) => s + m.y, 0) / members.length,
      items: members.map((m) => m.item),
    });
  }
  return clusters;
}
