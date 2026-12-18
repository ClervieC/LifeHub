import { describe, expect, it } from 'vitest';

import {
  callStatus,
  catchUp,
  countryStats,
  formatDuration,
  formatKm,
  formatMoveDate,
  groupByLocalTime,
  moveDateInput,
  nearby,
  parseMoveDate,
  sinceLabel,
  sortMoves,
} from './distance';

// 18 décembre 2026, 12:00 UTC → Paris 13:00, Bucarest 14:00, Montréal 07:00, Tokyo 21:00.
const NOON_UTC = new Date('2026-12-18T12:00:00Z');

describe('Heures du monde', () => {
  it('bon moment entre 9h et 22h, heure locale', () => {
    expect(callStatus('Europe/Paris', NOON_UTC)).toEqual({
      time: '13:00',
      good: true,
      minutesUntilGood: 0,
    });
    // Montréal 7:00 → bon moment dans 2 h
    expect(callStatus('America/Toronto', NOON_UTC)).toEqual({
      time: '07:00',
      good: false,
      minutesUntilGood: 120,
    });
    // Tokyo 21:00 → encore bon, 22:30 → plus bon, reprend à 9h (dans 10 h 30)
    expect(callStatus('Asia/Tokyo', NOON_UTC).good).toBe(true);
    const late = callStatus('Asia/Tokyo', new Date('2026-12-18T13:30:00Z'));
    expect(late).toEqual({ time: '22:30', good: false, minutesUntilGood: 630 });
  });

  it('bornes : 9:00 inclus, 22:00 exclu', () => {
    expect(callStatus('UTC', new Date('2026-12-18T09:00:00Z')).good).toBe(true);
    expect(callStatus('UTC', new Date('2026-12-18T08:59:00Z')).minutesUntilGood).toBe(1);
    expect(callStatus('UTC', new Date('2026-12-18T22:00:00Z')).good).toBe(false);
  });

  it('suit le changement d’heure (Paris en été = UTC+2)', () => {
    expect(callStatus('Europe/Paris', new Date('2026-07-01T07:00:00Z')).time).toBe('09:00');
  });

  it('formate les durées', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(150)).toBe('2 h 30');
  });

  it('regroupe par heure locale actuelle, d’ouest en est', () => {
    const groups = groupByLocalTime(
      [
        { name: 'Ana', timezone: 'Europe/Bucharest', city: 'Bucarest' },
        { name: 'Zoé', timezone: 'Europe/Paris', city: 'Lyon' },
        { name: 'Jonas', timezone: 'Europe/Berlin', city: 'Berlin' },
        { name: 'Léa', timezone: 'America/Toronto', city: 'Montréal' },
        { name: 'Sans ville', timezone: null, city: null },
        { name: 'Inconnu', timezone: 'Mars/Olympus', city: 'Olympus' },
      ],
      NOON_UTC,
    );
    expect(groups.map((g) => g.friends.map((f) => f.name))).toEqual([
      ['Léa'],
      ['Zoé', 'Jonas'],
      ['Ana'],
    ]);
    expect(groups.map((g) => g.offsetMinutes)).toEqual([-300, 60, 120]);
    expect(groups[1]!.cities).toEqual(['Lyon', 'Berlin']);
    expect(groups[0]!.status.good).toBe(false);
  });
});

describe('Qui est près de…', () => {
  const friends = [
    { name: 'Zoé', latitude: 45.764, longitude: 4.8357 }, // Lyon
    { name: 'Hugo', latitude: 45.1885, longitude: 5.7245 }, // Grenoble, ~95 km de Lyon
    { name: 'Ana', latitude: 44.4268, longitude: 26.1025 }, // Bucarest
    { name: 'Sans ville', latitude: null, longitude: null },
  ];
  const lyon = { latitude: 45.764, longitude: 4.8357 };

  it('150 km par défaut, du plus proche au plus loin', () => {
    expect(nearby(friends, lyon).map((n) => n.friend.name)).toEqual(['Zoé', 'Hugo']);
    expect(nearby(friends, lyon, 50).map((n) => n.friend.name)).toEqual(['Zoé']);
    expect(nearby(friends, lyon, 3000)).toHaveLength(3);
  });

  it('formate les distances', () => {
    expect(formatKm(0.2)).toBe('sur place');
    expect(formatKm(94.6)).toBe('95 km');
    expect(formatKm(1870.2).replace(/\s/g, ' ')).toBe('1 870 km');
  });
});

describe('statistiques par pays', () => {
  it('compte les amis et les villes, du plus grand au plus petit', () => {
    expect(
      countryStats([
        { country: 'FR', city: 'Lyon' },
        { country: 'RO', city: 'Bucarest' },
        { country: 'FR', city: 'Paris' },
        { country: 'FR', city: 'Lyon' },
        { country: 'DE', city: null },
        { country: null, city: null },
      ]),
    ).toEqual([
      { country: 'FR', count: 3, cities: ['Lyon', 'Paris'] },
      { country: 'DE', count: 1, cities: [] },
      { country: 'RO', count: 1, cities: ['Bucarest'] },
    ]);
  });
});

describe('Ça fait longtemps', () => {
  const today = '2026-12-18';
  const f = (name: string, lastContact: string | null, contactEveryDays: number | null) => ({
    name,
    lastContact,
    contactEveryDays,
  });

  it('classe les amis en retard (le plus en retard d’abord), puis jamais notés', () => {
    const { late, onTrack } = catchUp(
      [
        f('Pas suivi', '2020-01-01', null),
        f('Jamais', null, 30),
        f('Un peu', '2026-11-08', 30), // 40 j, 10 j de retard
        f('Beaucoup', '2026-06-01', 90), // 200 j, 110 j de retard
        f('Pile', '2026-11-18', 30), // 30 j : pas encore en retard
        f('Bientôt', '2026-12-10', 14), // 8 j, encore 6 j
      ],
      today,
    );
    expect(late.map((e) => e.friend.name)).toEqual(['Beaucoup', 'Un peu', 'Jamais']);
    expect(late.map((e) => e.overdueBy)).toEqual([110, 10, null]);
    expect(onTrack.map((e) => e.friend.name)).toEqual(['Pile', 'Bientôt']);
    expect(onTrack[1]!.daysSince).toBe(8);
  });

  it('libellés de durée', () => {
    expect(sinceLabel(0)).toBe('aujourd’hui');
    expect(sinceLabel(1)).toBe('hier');
    expect(sinceLabel(12)).toBe('il y a 12 jours');
    expect(sinceLabel(95)).toBe('il y a 3 mois');
    expect(sinceLabel(800)).toBe('il y a 2 ans');
  });
});

describe('déménagements', () => {
  it('lit les dates saisies', () => {
    expect(parseMoveDate('2018', 2026)).toBe('2018');
    expect(parseMoveDate('3/2018', 2026)).toBe('2018-03');
    expect(parseMoveDate(' 03 / 2018 ', 2026)).toBe('2018-03');
    expect(parseMoveDate('2018-11', 2026)).toBe('2018-11');
    expect(parseMoveDate('', 2026)).toBeNull();
    expect(parseMoveDate('13/2018', 2026)).toBe('invalid');
    expect(parseMoveDate('2031', 2026)).toBe('invalid');
    expect(parseMoveDate('hier', 2026)).toBe('invalid');
  });

  it('formate', () => {
    expect(formatMoveDate('2018-03')).toBe('mars 2018');
    expect(formatMoveDate('2018')).toBe('2018');
    expect(formatMoveDate(null)).toBe('date inconnue');
    expect(moveDateInput('2018-03')).toBe('03/2018');
    expect(moveDateInput('2018')).toBe('2018');
    expect(moveDateInput(null)).toBe('');
  });

  it('trie : dates inconnues d’abord, puis chronologique, puis ordre de saisie', () => {
    const m = (id: string, movedOn: string | null, createdAt: number) => ({
      id,
      placeId: id,
      movedOn,
      createdAt,
    });
    expect(
      sortMoves([
        m('lyon', '2024-09', 1),
        m('paris', null, 5),
        m('berlin', '2019', 2),
        m('bucarest', '2024-09', 3),
        m('nantes', '2019-06', 4),
      ]).map((x) => x.id),
    ).toEqual(['paris', 'berlin', 'nantes', 'lyon', 'bucarest']);
  });
});
