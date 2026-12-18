import { beforeEach, describe, expect, it } from 'vitest';

import { insertRow } from '../data/entities';
import { softDelete } from '../data/trash';
import type { Db } from '../db/client';
import { event, note, person, place } from '../db/schema';
import { createTestDatabase } from '../db/testing';
import { matchScore, searchAll, searchWords } from './search';

describe('recherche globale', () => {
  let db: Db;
  let zoe: string;

  beforeEach(async () => {
    db = (await createTestDatabase()).db;
    zoe = (
      await insertRow(db, person, {
        firstName: 'Zoé',
        lastName: 'Martin',
        nickname: 'Zozo',
        relation: 'friend',
      })
    ).id;
    await insertRow(db, person, { firstName: 'Hugo', lastName: 'Zoellner', relation: 'other' });
    await insertRow(db, note, {
      body: 'Zoé adore le café de la place Bellecour',
      entityType: 'person',
      entityId: zoe,
    });
    await insertRow(db, note, { body: 'Idée : apprendre le roumain' });
    await insertRow(db, place, { name: 'Café Bellecour', city: 'Lyon', country: 'FR' });
    await insertRow(db, place, { name: 'Bucharest', city: 'Bucharest', country: 'RO' });
    await insertRow(db, event, {
      title: 'Anniversaire de Zoé Martin',
      startAt: '1990-12-24',
      allDay: true,
      timezone: 'Europe/Paris',
      rrule: 'FREQ=YEARLY',
      sourceModule: 'friends',
      entityType: 'person',
      entityId: zoe,
    });
  });

  it('mots normalisés ; tous les mots doivent être présents', () => {
    expect(searchWords('  Zoé   MARTIN ')).toEqual(['zoe', 'martin']);
    expect(matchScore('Zoé Martin', ['zoe'])).toBe(0);
    expect(matchScore('Zoé Martin', ['mart'])).toBe(1);
    expect(matchScore('Bellecour', ['ecour'])).toBe(2);
    expect(matchScore('Zoé Martin', ['zoe', 'dupont'])).toBeNull();
  });

  it('regroupe par type : personne, note, lieu, événement', async () => {
    const groups = await searchAll(db, 'zoe');
    expect(groups.map((g) => [g.title, g.results.map((r) => r.title)])).toEqual([
      ['Personnes', ['Zoé Martin', 'Hugo Zoellner']],
      ['Notes', ['Zoé adore le café de la place Bellecour']],
      ['Événements', ['Anniversaire de Zoé Martin']],
    ]);
    const [people, notes, events] = groups;
    expect(people!.results[0]!.target).toEqual({ type: 'person', id: zoe, relation: 'friend' });
    // La note ouvre la personne à qui elle est rattachée.
    expect(notes!.results[0]).toMatchObject({
      subtitle: 'Zoé Martin',
      target: { type: 'person', id: zoe },
    });
    expect(events!.results[0]!.target).toMatchObject({
      type: 'event',
      sourceModule: 'friends',
      entityType: 'person',
      entityId: zoe,
    });
  });

  it('surnom, lieux, accents et casse', async () => {
    expect((await searchAll(db, 'ZOZO'))[0]!.results[0]!.title).toBe('Zoé Martin');
    const cafe = await searchAll(db, 'cafe bellecour');
    expect(cafe.map((g) => g.kind)).toEqual(['note', 'place']);
    expect(cafe[1]!.results[0]).toMatchObject({
      title: 'Café Bellecour',
      subtitle: 'Lyon, France',
    });
    expect((await searchAll(db, 'bucharest'))[0]!.results[0]).toMatchObject({
      subtitle: 'Roumanie',
    });
    expect(await searchAll(db, 'roumain')).toHaveLength(1);
    expect(await searchAll(db, '   ')).toEqual([]);
    expect(await searchAll(db, 'introuvable')).toEqual([]);
  });

  it('la corbeille est exclue (y compris les notes d’une personne supprimée)', async () => {
    await softDelete(db, 'person', zoe);
    const groups = await searchAll(db, 'zoe');
    expect(groups.map((g) => [g.kind, g.results.length])).toEqual([['person', 1]]);
  });
});
