import { describe, expect, it } from 'vitest';

import {
  ageOn,
  birthdayInput,
  birthdayStart,
  birthdayTitle,
  daysUntilBirthday,
  facetValues,
  filterFriends,
  formatBirthday,
  isBirthdayInProgress,
  parseBirthday,
  splitLines,
  splitList,
  type FriendSummary,
} from './model';

describe('parseBirthday', () => {
  it.each([
    ['12/05', { day: 12, month: 5, year: null }],
    ['12/5/1990', { day: 12, month: 5, year: 1990 }],
    ['1.2.90', { day: 1, month: 2, year: 1990 }],
    ['03-04-05', { day: 3, month: 4, year: 2005 }],
    ['1990-05-12', { day: 12, month: 5, year: 1990 }],
    ['29/02', { day: 29, month: 2, year: null }],
    ['29/02/2000', { day: 29, month: 2, year: 2000 }],
  ])('%s', (input, expected) => {
    expect(parseBirthday(input, 2026)).toEqual(expected);
  });

  it('vide → null', () => expect(parseBirthday('  ', 2026)).toBeNull());

  it('« / » final du masque de saisie ignoré', () =>
    expect(parseBirthday('12/05/', 2026)).toEqual({ day: 12, month: 5, year: null }));

  it('saisie en cours : pas d’erreur affichée', () => {
    for (const t of ['', '1', '12/', '12/0', '12/05/1', '12/05/199']) {
      expect(isBirthdayInProgress(t)).toBe(true);
    }
    for (const t of ['31/04/', '12/13', '12/05/2030']) expect(isBirthdayInProgress(t)).toBe(false);
  });

  it.each(['31/04', '29/02/2001', '12/13', 'demain', '12/05/2030', '0/05'])('refuse %s', (input) =>
    expect(parseBirthday(input, 2026)).toBe('invalid'),
  );

  it('aller-retour avec le champ de saisie', () => {
    expect(birthdayInput({ day: 3, month: 7, year: null })).toBe('03/07');
    expect(parseBirthday(birthdayInput({ day: 3, month: 7, year: 1988 }), 2026)).toEqual({
      day: 3,
      month: 7,
      year: 1988,
    });
  });
});

describe('anniversaires', () => {
  it('affichage', () => {
    expect(formatBirthday({ day: 1, month: 5, year: null })).toBe('1er mai');
    expect(formatBirthday({ day: 12, month: 8, year: 1990 })).toBe('12 août 1990');
  });

  it('titre avec élision', () => {
    expect(birthdayTitle('Zoé Martin')).toBe('Anniversaire de Zoé Martin');
    expect(birthdayTitle('Ana')).toBe('Anniversaire d’Ana');
    expect(birthdayTitle('Élodie')).toBe('Anniversaire d’Élodie');
    expect(birthdayTitle('Hugo')).toBe('Anniversaire de Hugo');
  });

  it('début de l’événement : année de naissance, sinon 2000 (bissextile)', () => {
    expect(birthdayStart({ day: 29, month: 2, year: null })).toBe('2000-02-29');
    expect(birthdayStart({ day: 12, month: 5, year: 1990 })).toBe('1990-05-12');
  });

  it('âge', () => {
    const b = { day: 12, month: 5, year: 1990 };
    expect(ageOn(b, '2026-05-11')).toBe(35);
    expect(ageOn(b, '2026-05-12')).toBe(36);
    expect(ageOn({ ...b, year: null }, '2026-05-12')).toBeNull();
  });

  it('jours avant le prochain anniversaire', () => {
    expect(daysUntilBirthday({ day: 17, month: 12, year: null }, '2026-12-17')).toBe(0);
    expect(daysUntilBirthday({ day: 24, month: 12, year: null }, '2026-12-17')).toBe(7);
    expect(daysUntilBirthday({ day: 1, month: 1, year: null }, '2026-12-17')).toBe(15);
    // 29/02 fêté le 28/02 en 2027 (non bissextile)
    expect(daysUntilBirthday({ day: 29, month: 2, year: null }, '2027-02-20')).toBe(8);
    expect(daysUntilBirthday({ day: 29, month: 2, year: null }, '2028-02-20')).toBe(9);
  });
});

describe('listes', () => {
  it('découpe sur virgules, sans doublons ni espaces', () => {
    expect(splitList(' Promo 2015,voyage  Japon ; promo 2015,, ')).toEqual([
      'Promo 2015',
      'voyage Japon',
    ]);
  });

  it('une entrée par ligne (les virgules restent)', () => {
    expect(splitLines('Chocolat noir, 70 %\n\nJazz\n')).toEqual(['Chocolat noir, 70 %', 'Jazz']);
  });
});

const friend = (over: Partial<FriendSummary>): FriendSummary => ({
  id: over.firstName ?? 'x',
  firstName: 'X',
  lastName: null,
  nickname: null,
  photoUri: null,
  birthday: null,
  city: null,
  country: null,
  timezone: null,
  latitude: null,
  longitude: null,
  groups: [],
  tags: [],
  contactEveryDays: null,
  lastContact: null,
  ...over,
});

describe('filterFriends', () => {
  const friends = [
    friend({
      firstName: 'Zoé',
      lastName: 'Martin',
      city: 'Lyon',
      country: 'FR',
      groups: ['Promo'],
    }),
    friend({
      firstName: 'Marie',
      lastName: 'Dupont',
      nickname: 'Mimi',
      city: 'Bucharest',
      country: 'RO',
    }),
    friend({
      firstName: 'Ana',
      lastName: 'Popescu',
      country: 'RO',
      tags: ['Escalade'],
      groups: ['promo'],
    }),
  ];
  const none = { query: '', group: null, country: null, tag: null };
  const names = (list: FriendSummary[]) => list.map((f) => f.firstName);

  it('sans filtre : tout, trié par nom', () => {
    expect(names(filterFriends(friends, none))).toEqual(['Ana', 'Marie', 'Zoé']);
  });

  it('recherche sans accents, début de mot, plusieurs mots', () => {
    expect(names(filterFriends(friends, { ...none, query: 'zoe' }))).toEqual(['Zoé']);
    expect(names(filterFriends(friends, { ...none, query: 'ma du' }))).toEqual(['Marie']);
    expect(names(filterFriends(friends, { ...none, query: 'mimi' }))).toEqual(['Marie']);
    expect(names(filterFriends(friends, { ...none, query: 'lyon' }))).toEqual(['Zoé']);
    expect(names(filterFriends(friends, { ...none, query: 'artin' }))).toEqual([]);
  });

  it('cherche aussi dans le nom du pays', () => {
    const countryName = (c: string) => (c === 'RO' ? 'Roumanie' : 'France');
    expect(names(filterFriends(friends, { ...none, query: 'roum' }, countryName))).toEqual([
      'Ana',
      'Marie',
    ]);
  });

  it('filtres groupe (casse ignorée), pays, tag', () => {
    expect(names(filterFriends(friends, { ...none, group: 'PROMO' }))).toEqual(['Ana', 'Zoé']);
    expect(names(filterFriends(friends, { ...none, country: 'RO' }))).toEqual(['Ana', 'Marie']);
    expect(names(filterFriends(friends, { ...none, tag: 'escalade' }))).toEqual(['Ana']);
    expect(names(filterFriends(friends, { ...none, country: 'RO', query: 'ma' }))).toEqual([
      'Marie',
    ]);
  });

  it('valeurs de filtre triées par fréquence', () => {
    expect(facetValues(['Promo', 'Stage', 'promo', null, 'Voyage', 'Stage', 'Promo'])).toEqual([
      'Promo',
      'Stage',
      'Voyage',
    ]);
  });
});
