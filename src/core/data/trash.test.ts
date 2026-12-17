import { beforeEach, describe, expect, it } from 'vitest';

import type { Db } from '../db/client';
import { event, note, person, reminder } from '../db/schema';
import { createTestDatabase } from '../db/testing';
import { loadReminderInputs } from '../reminders/queries';
import { getRow, insertRow, listRows, tagEntity } from './entities';
import { relatedEntities } from './related';
import { listTrash, purgeTrash, restore, softDelete } from './trash';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

let db: Db;

async function seedPerson() {
  const lea = await insertRow(db, person, { firstName: 'Léa', relation: 'friend' }, T0);
  const birthday = await insertRow(
    db,
    event,
    {
      title: 'Anniversaire de Léa',
      startAt: '1994-06-12',
      allDay: true,
      timezone: 'Europe/Bucharest',
      rrule: 'FREQ=YEARLY',
      sourceModule: 'friends',
      entityType: 'person',
      entityId: lea.id,
    },
    T0,
  );
  await insertRow(db, reminder, { eventId: birthday.id, offsetDays: 7, slot: 'morning' }, T0);
  await insertRow(db, note, { body: 'Aime le thé', entityType: 'person', entityId: lea.id }, T0);
  await tagEntity(db, 'person', lea.id, 'Erasmus', T0);
  return { lea, birthday };
}

beforeEach(async () => {
  ({ db } = await createTestDatabase());
});

describe('entités liées', () => {
  it('retrouve événements (avec rappels), notes et étiquettes', async () => {
    const { lea } = await seedPerson();
    const related = await relatedEntities(db, 'person', lea.id);
    expect(related.events).toHaveLength(1);
    expect(related.events[0]!.reminders).toHaveLength(1);
    expect(related.notes.map((n) => n.body)).toEqual(['Aime le thé']);
    expect(related.tags.map((t) => t.name)).toEqual(['Erasmus']);
  });

  it('réutilise une étiquette existante sans tenir compte de la casse', async () => {
    const { lea } = await seedPerson();
    await tagEntity(db, 'person', lea.id, 'erasmus');
    expect((await relatedEntities(db, 'person', lea.id)).tags).toHaveLength(1);
  });
});

describe('corbeille', () => {
  it('supprimer une personne emporte ce qu’elle possède, et coupe ses rappels', async () => {
    const { lea } = await seedPerson();
    expect(await loadReminderInputs(db)).toHaveLength(1);

    await softDelete(db, 'person', lea.id, T0 + DAY);

    expect(await listRows(db, person)).toHaveLength(0);
    const related = await relatedEntities(db, 'person', lea.id);
    expect(related.events).toHaveLength(0);
    expect(related.notes).toHaveLength(0);
    expect(related.tags).toHaveLength(0);
    expect(await loadReminderInputs(db)).toHaveLength(0);
  });

  it('la corbeille ne montre que l’élément supprimé, pas ce qu’il emporte', async () => {
    const { lea } = await seedPerson();
    await softDelete(db, 'person', lea.id, T0 + DAY);
    expect((await listTrash(db)).map((i) => [i.type, i.label])).toEqual([['person', 'Léa']]);
  });

  it('restaurer remet tout ce qui avait été supprimé en même temps', async () => {
    const { lea } = await seedPerson();
    await softDelete(db, 'person', lea.id, T0 + DAY);
    await restore(db, 'person', lea.id, T0 + 2 * DAY);

    const related = await relatedEntities(db, 'person', lea.id);
    expect(related.events).toHaveLength(1);
    expect(related.events[0]!.reminders).toHaveLength(1);
    expect(related.notes).toHaveLength(1);
    expect(related.tags).toHaveLength(1);
    expect(await listTrash(db)).toHaveLength(0);
  });

  it('restaurer ne ressuscite pas ce qui avait été supprimé séparément avant', async () => {
    const { lea } = await seedPerson();
    const [n] = (await relatedEntities(db, 'person', lea.id)).notes;
    await softDelete(db, 'note', n!.id, T0 + DAY);
    await softDelete(db, 'person', lea.id, T0 + 2 * DAY);
    await restore(db, 'person', lea.id, T0 + 3 * DAY);

    expect((await relatedEntities(db, 'person', lea.id)).notes).toHaveLength(0);
    expect((await listTrash(db)).map((i) => i.type)).toEqual(['note']);
  });

  it('purge seulement ce qui est dans la corbeille depuis plus de 30 jours', async () => {
    const { lea } = await seedPerson();
    const paris = await insertRow(db, (await import('../db/schema')).place, { name: 'Paris' }, T0);
    await softDelete(db, 'person', lea.id, T0);
    await softDelete(db, 'place', paris.id, T0 + 10 * DAY);

    expect(await purgeTrash(db, T0 + 29 * DAY)).toBe(0);
    const purged = await purgeTrash(db, T0 + 31 * DAY);
    // Léa + son événement + son rappel + sa note + son lien d'étiquette
    expect(purged).toBe(5);
    expect(await getRow(db, person, lea.id)).toBeNull();
    expect(await getRow(db, (await import('../db/schema')).place, paris.id)).not.toBeNull();
  });

  it('supprimer deux fois ne change pas la date de suppression', async () => {
    const { lea } = await seedPerson();
    expect(await softDelete(db, 'person', lea.id, T0 + DAY)).toBe(true);
    expect(await softDelete(db, 'person', lea.id, T0 + 5 * DAY)).toBe(false);
    expect((await getRow(db, person, lea.id))!.deletedAt).toBe(T0 + DAY);
  });
});
