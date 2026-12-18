import { beforeEach, describe, expect, it } from 'vitest';

import { insertRow } from '../data/entities';
import type { Db } from '../db/client';
import { event, reminder } from '../db/schema';
import { createTestDatabase } from '../db/testing';
import { loadReminderInputs } from '../reminders/queries';
import { parseQuickAdd } from '../quickAdd/parse';
import { createQuickEvent, deleteEvent, getEvent, loadAgenda, updateEvent } from './queries';

const HERE = 'Europe/Bucharest';
const TODAY = '2026-12-18';

describe('agenda : données', () => {
  let db: Db;
  beforeEach(async () => {
    db = (await createTestDatabase()).db;
  });

  it('ajout rapide : événement « core » + rappel le matin même', async () => {
    const created = await createQuickEvent(
      db,
      parseQuickAdd('Dentiste mardi 14h', TODAY)!,
      1,
      HERE,
    );
    expect(created).toMatchObject({
      title: 'Dentiste',
      startAt: '2026-12-22T14:00',
      allDay: false,
      timezone: HERE,
      sourceModule: 'core',
      rrule: null,
    });
    expect((await loadReminderInputs(db)).map((r) => [r.offsetDays, r.slot])).toEqual([
      [0, 'morning'],
    ]);
    await expect(createQuickEvent(db, parseQuickAdd('demain', TODAY)!)).rejects.toThrow(/titre/);
  });

  it('agenda : occurrences de tous les modules + rappel J-7 d’un anniversaire', async () => {
    await createQuickEvent(db, parseQuickAdd('Courses demain', TODAY)!, 1, HERE);
    const birthday = await insertRow(db, event, {
      title: 'Anniversaire de Zoé',
      startAt: '1990-12-24',
      allDay: true,
      timezone: HERE,
      rrule: 'FREQ=YEARLY',
      sourceModule: 'friends',
      entityType: 'person',
      entityId: 'zoe',
    });
    await insertRow(db, reminder, { eventId: birthday.id, offsetDays: 7, slot: 'morning' });
    const items = await loadAgenda(db, '2026-12-17', '2026-12-24', HERE);
    expect(items.map((i) => [i.date, i.event.title, i.advance?.daysBefore ?? 0])).toEqual([
      ['2026-12-17', 'Anniversaire de Zoé', 7],
      ['2026-12-19', 'Courses', 0],
      ['2026-12-24', 'Anniversaire de Zoé', 0],
    ]);
  });

  it('modifier : titre, heure, créneau du rappel, puis plus de rappel', async () => {
    const { id } = await createQuickEvent(db, parseQuickAdd('Call demain', TODAY)!, 1, HERE);
    await updateEvent(db, id, {
      title: 'Appel Ana',
      date: '2026-12-20',
      time: '18:30',
      reminderSlot: 'afternoon',
    });
    let detail = await getEvent(db, id);
    expect(detail!.event).toMatchObject({
      title: 'Appel Ana',
      startAt: '2026-12-20T18:30',
      allDay: false,
    });
    expect(detail!.reminders.map((r) => [r.slot, r.active])).toEqual([['afternoon', true]]);

    await updateEvent(db, id, {
      title: 'Appel Ana',
      date: '2026-12-20',
      time: null,
      reminderSlot: null,
    });
    detail = await getEvent(db, id);
    expect(detail!.event).toMatchObject({ startAt: '2026-12-20', allDay: true });
    expect(await loadReminderInputs(db)).toEqual([]);

    await expect(
      updateEvent(db, id, { title: 'x', date: '2026-12-20', time: '25:00', reminderSlot: null }),
    ).rejects.toThrow(/Heure/);
  });

  it('« Fait » : l’événement et ses rappels passent à la corbeille', async () => {
    const { id } = await createQuickEvent(db, parseQuickAdd('Pharmacie', TODAY)!, 1, HERE);
    await deleteEvent(db, id);
    expect(await getEvent(db, id)).toBeNull();
    expect(await loadAgenda(db, TODAY, TODAY, HERE)).toEqual([]);
    expect(await loadReminderInputs(db)).toEqual([]);
  });
});
