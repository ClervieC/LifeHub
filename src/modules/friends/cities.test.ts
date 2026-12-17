import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { countryName, matchCity, parseCities, searchCities } from './cities';

// Même format que public/data/cities-v1.txt (triées par population).
const FIXTURE = [
  'Europe/Paris\tEurope/Bucharest\tAmerica/Chicago',
  'Île-de-France\tBucureşti\tIllinois\tAuvergne-Rhône-Alpes',
  'Paris\tLutetia\tFR\t0\t48.85\t2.35\t0',
  'Bucharest\tBucarest|Bukarest\tRO\t1\t44.43\t26.11\t1',
  'Lyon\t\tFR\t3\t45.75\t4.85\t0',
  'Saint-Étienne\t\tFR\t3\t45.43\t4.39\t0',
  'Paris\t\tUS\t2\t39.61\t-87.7\t2',
].join('\n');

describe('villes', () => {
  const index = parseCities(FIXTURE);

  it('lit le format compact', () => {
    expect(index.cities[1]).toEqual({
      name: 'Bucharest',
      altNames: ['Bucarest', 'Bukarest'],
      country: 'RO',
      region: 'Bucureşti',
      latitude: 44.43,
      longitude: 26.11,
      timezone: 'Europe/Bucharest',
      rank: 1,
    });
  });

  it('recherche par début de nom, autres noms, sans accents ni tirets', () => {
    const names = (q: string) => searchCities(index, q).map((c) => `${c.name}/${c.country}`);
    expect(names('par')).toEqual(['Paris/FR', 'Paris/US']);
    expect(names('bucar')).toEqual(['Bucharest/RO']);
    expect(names('saint e')).toEqual(['Saint-Étienne/FR']);
    expect(names('etienne')).toEqual(['Saint-Étienne/FR']);
    expect(names('l')).toEqual([]);
  });

  it('correspondance exacte pour l’import (nom de pays en français)', () => {
    expect(matchCity(index, 'Paris', 'États-Unis')?.country).toBe('US');
    expect(matchCity(index, 'paris')?.country).toBe('FR');
    expect(matchCity(index, 'Bucarest', 'Roumanie')?.name).toBe('Bucharest');
    expect(matchCity(index, 'Atlantis')).toBeNull();
  });

  it('tolère les fins de ligne Windows (checkout Git avec autocrlf)', () => {
    const crlf = parseCities(FIXTURE.replace(/\n/g, '\r\n'));
    expect(crlf.cities[1]?.timezone).toBe('Europe/Bucharest');
    expect(crlf.cities[0]?.rank).toBe(0);
    expect(searchCities(crlf, 'lyon')[0]?.timezone).toBe('Europe/Paris');
  });

  it('noms de pays en français', () => {
    expect(countryName('RO')).toBe('Roumanie');
  });

  it('le fichier embarqué se lit et trouve les grandes villes', () => {
    const file = path.resolve(__dirname, '../../../public/data/cities-v1.txt');
    const real = parseCities(fs.readFileSync(file, 'utf8'));
    expect(real.cities.length).toBeGreaterThan(30_000);
    expect(searchCities(real, 'bucarest')[0]).toMatchObject({
      name: 'Bucharest',
      timezone: 'Europe/Bucharest',
    });
    expect(searchCities(real, 'londres')[0]?.country).toBe('GB');
    expect(searchCities(real, 'lyon')[0]?.timezone).toBe('Europe/Paris');
  });
});
