/**
 * Autocomplétion de ville, entièrement locale : liste GeoNames (villes de plus de
 * 15 000 habitants, CC BY 4.0) embarquée dans public/data, générée par scripts/build-cities.mjs.
 * Aucune requête vers un service tiers : ce qu'on tape ne quitte pas l'appareil.
 */
import type { CityRef } from './model';
import { normalize } from './model';

export const CITIES_URL = '/data/cities-v1.txt';

export interface City {
  name: string;
  /** Autres noms (« Bucarest » pour Bucharest). */
  altNames: string[];
  country: string;
  region: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  /** Rang par population (0 = la plus peuplée). */
  rank: number;
}

export interface CityIndex {
  cities: City[];
  /** Clés de recherche normalisées, alignées sur `cities`. */
  keys: string[][];
}

/** Lit le fichier texte (voir le format dans scripts/build-cities.mjs). */
export function parseCities(text: string): CityIndex {
  const [tzLine = '', regionLine = '', ...rows] = text.split(/\r?\n/);
  const timezones = tzLine.split('\t');
  const regions = regionLine.split('\t');
  const cities: City[] = [];
  const keys: string[][] = [];
  for (const row of rows) {
    const [name, alt, country, region, lat, lng, tz] = row.split('\t');
    if (!name || !country || tz === undefined) continue;
    const altNames = alt ? alt.split('|') : [];
    cities.push({
      name,
      altNames,
      country,
      region: region ? (regions[Number(region)] ?? null) : null,
      latitude: Number(lat),
      longitude: Number(lng),
      timezone: timezones[Number(tz)] ?? 'UTC',
      rank: cities.length,
    });
    keys.push([normalize(name), ...altNames.map(normalize)]);
  }
  return { cities, keys };
}

/**
 * Villes dont un nom commence par la saisie (puis qui le contiennent), les plus peuplées d'abord.
 * « bucar » → Bucharest ; « saint p » → Saint Petersburg, Saint-Paul…
 */
export function searchCities(index: CityIndex, query: string, limit = 8): City[] {
  const q = normalize(query).replace(/[-']/g, ' ');
  if (q.length < 2) return [];
  const prefix: City[] = [];
  const inside: City[] = [];
  for (let i = 0; i < index.cities.length && prefix.length < limit; i++) {
    const names = index.keys[i]!.map((k) => k.replace(/[-']/g, ' '));
    if (names.some((k) => k.startsWith(q))) prefix.push(index.cities[i]!);
    else if (inside.length < limit && q.length >= 3 && names.some((k) => k.includes(` ${q}`))) {
      inside.push(index.cities[i]!);
    }
  }
  return [...prefix, ...inside].slice(0, limit);
}

let loading: Promise<CityIndex> | null = null;

/** Charge la liste une seule fois (~450 Ko compressés, gardés en cache par le service worker). */
export function loadCities(): Promise<CityIndex> {
  loading ??= fetch(CITIES_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`Villes indisponibles (${r.status})`);
      return r.text();
    })
    .then(parseCities)
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

const countryNames = (() => {
  try {
    return new Intl.DisplayNames(['fr'], { type: 'region' });
  } catch {
    return null;
  }
})();

/** « RO » → « Roumanie ». */
export function countryName(code: string): string {
  try {
    return countryNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export function toCityRef(city: City): CityRef {
  return {
    name: city.name,
    country: city.country,
    region: city.region,
    latitude: city.latitude,
    longitude: city.longitude,
    timezone: city.timezone,
  };
}

/** Meilleure correspondance exacte (import vCard : « Lyon », « France »). */
export function matchCity(index: CityIndex, name: string, country?: string): City | null {
  const key = normalize(name);
  if (!key) return null;
  const countryKey = country ? normalize(country) : null;
  for (let i = 0; i < index.cities.length; i++) {
    if (!index.keys[i]!.includes(key)) continue;
    const city = index.cities[i]!;
    if (
      !countryKey ||
      normalize(city.country) === countryKey ||
      normalize(countryName(city.country)) === countryKey
    ) {
      return city;
    }
  }
  return null;
}
