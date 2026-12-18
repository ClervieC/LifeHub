import { describe, expect, it } from 'vitest';

import {
  circlePath,
  clampViewport,
  clusterPoints,
  destination,
  distanceKm,
  fitPoints,
  MAP_HEIGHT,
  MAP_WIDTH,
  project,
  toScreen,
  WORLD_VIEW,
  zoomAround,
} from './geo';

const PARIS = { latitude: 48.8566, longitude: 2.3522 };
const BUCAREST = { latitude: 44.4268, longitude: 26.1025 };
const LYON = { latitude: 45.764, longitude: 4.8357 };

describe('projection Equal Earth', () => {
  it('place (0, 0) au centre de la carte', () => {
    const p = project(0, 0);
    expect(p.x).toBeCloseTo(MAP_WIDTH / 2, 6);
    expect(p.y).toBeCloseTo(MAP_HEIGHT / 2, 0);
  });

  it('les bords du monde sont aux bords de la carte', () => {
    expect(project(0, -180).x).toBeCloseTo(0, 6);
    expect(project(0, 180).x).toBeCloseTo(MAP_WIDTH, 6);
    expect(project(90, 0).y).toBeCloseTo(0, 6);
    expect(project(-90, 0).y).toBeCloseTo(MAP_HEIGHT, 0);
  });

  it('le nord est en haut, l’est à droite', () => {
    const paris = project(PARIS.latitude, PARIS.longitude);
    const bucarest = project(BUCAREST.latitude, BUCAREST.longitude);
    expect(bucarest.x).toBeGreaterThan(paris.x);
    expect(bucarest.y).toBeGreaterThan(paris.y);
  });
});

describe('distances', () => {
  it('Paris–Bucarest ≈ 1 870 km, Paris–Lyon ≈ 392 km', () => {
    expect(distanceKm(PARIS, BUCAREST)).toBeGreaterThan(1850);
    expect(distanceKm(PARIS, BUCAREST)).toBeLessThan(1890);
    expect(distanceKm(PARIS, LYON)).toBeGreaterThan(385);
    expect(distanceKm(PARIS, LYON)).toBeLessThan(400);
  });

  it('distance nulle sur place, symétrique', () => {
    expect(distanceKm(PARIS, PARIS)).toBe(0);
    expect(distanceKm(PARIS, LYON)).toBeCloseTo(distanceKm(LYON, PARIS), 9);
  });

  it('destination() retombe à la bonne distance, y compris à travers l’antiméridien', () => {
    for (const bearing of [0, 45, 90, 180, 270]) {
      const p = destination(PARIS, bearing, 150);
      expect(distanceKm(PARIS, p)).toBeCloseTo(150, 3);
    }
    const fidji = { latitude: -17.7, longitude: 179.9 };
    const east = destination(fidji, 90, 100);
    expect(east.longitude).toBeLessThan(-179);
    expect(distanceKm(fidji, east)).toBeCloseTo(100, 3);
  });

  it('le cercle lève le crayon à l’antiméridien', () => {
    const path = circlePath({ latitude: -17.7, longitude: 179.9 }, 100, 36);
    expect(path.match(/M/g)!.length).toBeGreaterThan(1);
    expect(circlePath(PARIS, 150, 36).match(/M/g)!.length).toBe(1);
  });
});

describe('vue de la carte', () => {
  const size = { width: 400, height: 300 };

  it('borne le zoom et garde la carte dans le cadre', () => {
    const v = clampViewport({ center: { x: -500, y: 9999 }, zoom: 1000 }, size);
    expect(v.zoom).toBe(40);
    const topLeft = toScreen({ x: 0, y: 0 }, v, size);
    expect(topLeft.x).toBeLessThanOrEqual(0);
    const bottom = toScreen({ x: 0, y: MAP_HEIGHT }, v, size);
    expect(bottom.y).toBeGreaterThanOrEqual(size.height - 1e-6);
  });

  it('au zoom 1, le monde remplit la largeur', () => {
    const v = clampViewport(WORLD_VIEW, size);
    expect(toScreen({ x: 0, y: 0 }, v, size).x).toBeCloseTo(0, 6);
    expect(toScreen({ x: MAP_WIDTH, y: 0 }, v, size).x).toBeCloseTo(size.width, 6);
  });

  it('zoome en gardant le point sous le curseur', () => {
    const start = clampViewport({ center: { x: 500, y: 240 }, zoom: 3 }, size);
    const anchor = { x: 300, y: 80 };
    const k = (z: number) => (size.width / MAP_WIDTH) * z;
    const under = (v: typeof start) => ({
      x: v.center.x + (anchor.x - size.width / 2) / k(v.zoom),
      y: v.center.y + (anchor.y - size.height / 2) / k(v.zoom),
    });
    const zoomed = zoomAround(start, 2, anchor, size);
    expect(zoomed.zoom).toBe(6);
    expect(under(zoomed).x).toBeCloseTo(under(start).x, 6);
    expect(under(zoomed).y).toBeCloseTo(under(start).y, 6);
    expect(zoomAround(WORLD_VIEW, 0.5, anchor, size).zoom).toBe(1);
  });

  it('englobe les points donnés', () => {
    const points = [PARIS, BUCAREST, LYON].map((c) => project(c.latitude, c.longitude));
    const v = fitPoints(points, size, 40);
    expect(v.zoom).toBeGreaterThan(1);
    for (const p of points) {
      const s = toScreen(p, v, size);
      expect(s.x).toBeGreaterThanOrEqual(39);
      expect(s.x).toBeLessThanOrEqual(size.width - 39);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThanOrEqual(size.height);
    }
    expect(fitPoints([], size)).toEqual(WORLD_VIEW);
  });
});

describe('regroupement des pins', () => {
  it('regroupe les points proches, garde les autres seuls', () => {
    const clusters = clusterPoints(
      [
        { item: 'a', x: 0, y: 0 },
        { item: 'b', x: 10, y: 0 },
        { item: 'c', x: 100, y: 100 },
        { item: 'd', x: 0, y: 12 },
      ],
      20,
    );
    expect(clusters.map((c) => c.items)).toEqual([['a', 'b', 'd'], ['c']]);
    expect(clusters[0]!.x).toBeCloseTo(10 / 3);
    expect(clusters[0]!.y).toBeCloseTo(4);
  });

  it('même ville = un seul groupe quel que soit le zoom', () => {
    const same = [1, 2, 3].map((i) => ({ item: i, x: 50, y: 50 }));
    expect(clusterPoints(same, 1)).toHaveLength(1);
  });
});
