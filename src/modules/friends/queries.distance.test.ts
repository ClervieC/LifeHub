import { beforeEach, describe, expect, it } from 'vitest';

import { createFieldCipher, type FieldCipher } from '../../core/crypto/fieldCipher';
import type { Db } from '../../core/db/client';
import { event } from '../../core/db/schema';
import { createTestDatabase } from '../../core/db/testing';
import { loadReminderInputs } from '../../core/reminders/queries';
import { remindersBetween } from '../../core/reminders/schedule';
import { emptyFriendInput, type CityRef, type FriendInput } from './model';
import {
  addMove,
  CATCH_UP_TITLE,
  deleteInteraction,
  deleteMove,
  getFriend,
  isCatchUpReminderOn,
  listFriends,
  logInteraction,
  nextSunday,
  saveFriend,
  setCatchUpReminder,
  setMoveDate,
} from './queries';

const city = (name: string, country: string, latitude: number, longitude: number): CityRef => ({
  name,
  country,
  latitude,
  longitude,
  timezone: 'Europe/Paris',
});
const LYON = city('Lyon', 'FR', 45.764, 4.8357);
const PARIS = city('Paris', 'FR', 48.8566, 2.3522);
const BUCAREST = { ...city('Bucarest', 'RO', 44.4268, 26.1025), timezone: 'Europe/Bucharest' };

const ana = (over: Partial<FriendInput> = {}): FriendInput => ({
  ...emptyFriendInput(),
  firstName: 'Ana',
  city: LYON,
  ...over,
});

const DEC_2026 = Date.UTC(2026, 11, 18, 12);

describe('module Amis : vie à distance', () => {
  let db: Db;
  let cipher: FieldCipher;

  beforeEach(async () => {
    db = (await createTestDatabase()).db;
    cipher = createFieldCipher(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]),
    );
  });

  const moves = async (id: string) =>
    (await getFriend(db, cipher, id))!.moves.map((m) => [m.city, m.movedOn, m.current]);

  it('première ville : arrivée à date inconnue, marquée actuelle', async () => {
    const id = await saveFriend(db, cipher, ana());
    expect(await moves(id)).toEqual([['Lyon', null, true]]);
  });

  it('changement de ville : l’ancienne reste dans la frise, la nouvelle date de ce mois', async () => {
    const id = await saveFriend(db, cipher, ana(), undefined, Date.UTC(2020, 0, 1));
    await saveFriend(db, cipher, ana({ city: BUCAREST }), id, DEC_2026);
    expect(await moves(id)).toEqual([
      ['Lyon', null, false],
      ['Bucarest', '2026-12', true],
    ]);
    // Ré-enregistrer sans changer de ville n'ajoute rien.
    await saveFriend(db, cipher, ana({ city: BUCAREST, nickname: 'Ani' }), id, DEC_2026);
    expect(await moves(id)).toHaveLength(2);
    // Retour à Lyon : nouvelle arrivée, Lyon redevient la ville actuelle (la dernière).
    await saveFriend(db, cipher, ana(), id, DEC_2026 + 1);
    expect(await moves(id)).toEqual([
      ['Lyon', null, false],
      ['Bucarest', '2026-12', false],
      ['Lyon', '2026-12', true],
    ]);
  });

  it('fiche antérieure à l’historique : la ville actuelle apparaît quand même', async () => {
    const id = await saveFriend(db, cipher, ana());
    const detail = await getFriend(db, cipher, id);
    await deleteMove(db, detail!.moves[0]!.id!);
    expect(await moves(id)).toEqual([['Lyon', null, true]]);
    const implicit = (await getFriend(db, cipher, id))!.moves[0]!;
    expect(implicit.id).toBeNull();
    // La dater crée la ligne.
    await setMoveDate(db, id, implicit, '2021');
    expect(await moves(id)).toEqual([['Lyon', '2021', true]]);
    expect((await getFriend(db, cipher, id))!.moves[0]!.id).not.toBeNull();
  });

  it('ajouter, dater et supprimer une ville passée', async () => {
    const id = await saveFriend(db, cipher, ana());
    await addMove(db, id, PARIS, '2015');
    expect(await moves(id)).toEqual([
      ['Lyon', null, true],
      ['Paris', '2015', false],
    ]);
    // Une fois Lyon datée, l'ordre se remet d'aplomb.
    const lyon = (await getFriend(db, cipher, id))!.moves.find((m) => m.city === 'Lyon')!;
    await setMoveDate(db, id, lyon, '2019-09');
    expect(await moves(id)).toEqual([
      ['Paris', '2015', false],
      ['Lyon', '2019-09', true],
    ]);
    const paris = (await getFriend(db, cipher, id))!.moves.find((m) => m.city === 'Paris')!;
    await deleteMove(db, paris.id!);
    expect(await moves(id)).toEqual([['Lyon', '2019-09', true]]);
  });

  it('dernières nouvelles : la plus récente dans la liste, l’historique sur la fiche', async () => {
    const id = await saveFriend(db, cipher, ana({ contactEveryDays: 30 }));
    const other = await saveFriend(db, cipher, ana({ firstName: 'Zoé' }));
    await logInteraction(db, id, 'message', '2026-10-02');
    await logInteraction(db, id, 'call', '2026-12-01');
    await logInteraction(db, id, 'meet', '2026-11-15');
    const list = await listFriends(db);
    expect(list.find((f) => f.id === id)).toMatchObject({
      lastContact: '2026-12-01',
      contactEveryDays: 30,
      latitude: 45.764,
      longitude: 4.8357,
    });
    expect(list.find((f) => f.id === other)).toMatchObject({
      lastContact: null,
      contactEveryDays: null,
    });

    const detail = await getFriend(db, cipher, id);
    expect(detail!.input.contactEveryDays).toBe(30);
    expect(detail!.interactions.map((i) => [i.onDate, i.kind])).toEqual([
      ['2026-12-01', 'call'],
      ['2026-11-15', 'meet'],
      ['2026-10-02', 'message'],
    ]);
    await deleteInteraction(db, detail!.interactions[0]!.id);
    expect((await listFriends(db)).find((f) => f.id === id)!.lastContact).toBe('2026-11-15');
    await expect(logInteraction(db, id, 'call', '01/12/2026')).rejects.toThrow();
  });

  it('rappel hebdo : le dimanche en fin d’après-midi, activable et désactivable', async () => {
    expect(nextSunday('2026-12-18')).toBe('2026-12-20'); // vendredi → dimanche
    expect(nextSunday('2026-12-20')).toBe('2026-12-20');

    expect(await isCatchUpReminderOn(db)).toBe(false);
    await setCatchUpReminder(db, false, DEC_2026, 'Europe/Paris');
    expect(await db.select().from(event)).toHaveLength(0);

    await setCatchUpReminder(db, true, DEC_2026, 'Europe/Paris');
    expect(await isCatchUpReminderOn(db)).toBe(true);
    const due = remindersBetween(await loadReminderInputs(db), '2026-12-18', '2026-12-31');
    expect(due.map((d) => [d.day, d.slot, d.title])).toEqual([
      ['2026-12-20', 'afternoon', CATCH_UP_TITLE],
      ['2026-12-27', 'afternoon', CATCH_UP_TITLE],
    ]);

    await setCatchUpReminder(db, false, DEC_2026);
    expect(await isCatchUpReminderOn(db)).toBe(false);
    expect(await loadReminderInputs(db)).toEqual([]);

    // Réactiver réutilise le même événement.
    await setCatchUpReminder(db, true, DEC_2026);
    expect(await db.select().from(event)).toHaveLength(1);
    expect(await loadReminderInputs(db)).toHaveLength(1);
  });
});
