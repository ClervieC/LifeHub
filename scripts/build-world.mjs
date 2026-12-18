// Génère public/data/world-v1.json : le fond de carte du monde, déjà projeté.
//
// Source : Natural Earth 1:110m (domaine public), via le paquet npm world-atlas (TopoJSON).
// Projection : Equal Earth, la MÊME fonction que l'appli (src/modules/friends/geo.ts),
// pour que les pins tombent au bon endroit.
//
// Usage (Node 24, qui exécute directement le TypeScript de geo.ts) :
//   node scripts/build-world.mjs
//
// Changer le format = changer de nom de fichier (world-v2.json) : le service worker
// garde l'ancien en cache.
import fs from 'node:fs';
import { createRequire } from 'node:module';

import { feature } from 'topojson-client';

import { MAP_HEIGHT, MAP_WIDTH, project } from '../src/modules/friends/geo.ts';

const require = createRequire(import.meta.url);
const topology = require('world-atlas/countries-110m.json');
const countries = feature(topology, topology.objects.countries).features;

/** Un anneau de [lng, lat] → sous-chemin SVG, en levant le crayon à l'antiméridien. */
function ringPath(ring) {
  let d = '';
  let previous = null;
  for (const [lng, lat] of ring) {
    const { x, y } = project(lat, lng);
    const jump = previous !== null && Math.abs(lng - previous) > 180;
    d += `${d === '' || jump ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    previous = lng;
  }
  return `${d}Z`;
}

function geometryPath(geometry) {
  if (!geometry) return '';
  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  return polygons.flatMap((polygon) => polygon.map(ringPath)).join('');
}

const out = {
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  source: 'Natural Earth 1:110m (domaine public), projection Equal Earth',
  countries: countries
    .map((c) => ({ name: c.properties?.name ?? '', d: geometryPath(c.geometry) }))
    // L'Antarctique prend beaucoup de place pour aucun ami.
    .filter((c) => c.d && c.name !== 'Antarctica'),
};

fs.mkdirSync('public/data', { recursive: true });
const file = 'public/data/world-v1.json';
fs.writeFileSync(file, JSON.stringify(out));
console.log(
  `${file} : ${out.countries.length} pays, ${(fs.statSync(file).size / 1024).toFixed(0)} Ko`,
);
