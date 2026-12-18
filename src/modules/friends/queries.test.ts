import { beforeEach, describe, expect, it } from 'vitest';

import { createFieldCipher, type FieldCipher } from '../../core/crypto/fieldCipher';
import { purgeTrash, restore } from '../../core/data/trash';
import type { Db } from '../../core/db/client';
import { event, place, reminder } from '../../core/db/schema';
import { createTestDatabase, type TestDatabase } from '../../core/db/testing';
import { loadReminderInputs } from '../../core/reminders/queries';
import { remindersBetween } from '../../core/reminders/schedule';
import { emptyFriendInput, type FriendInput } from './model';
import {
  addNote,
  deleteFriend,
  findByName,
  getFriend,
  listFriends,
  logInteraction,
  saveFriend,
} from './queries';

const LYON = {
  name: 'Lyon',
  country: 'FR',
  latitude: 45.75,
  longitude: 4.85,
  timezone: 'Europe/Paris',
};

function zoe(over: Partial<FriendInput> = {}): FriendInput {
  return {
    ...emptyFriendInput(),
    firstName: 'Zoé',
    lastName: 'Martin',
    birthday: { day: 24, month: 12, year: 1990 },
    city: LYON,
    groups: ['Promo 2012'],
    languages: ['français', 'anglais'],
    contacts: [
      { type: 'whatsapp', value: '+33612345678', preferred: false },
      { type: 'email', value: 'zoe@exemple.fr', preferred: true },
      { type: 'instagram', value: '  ', preferred: false },
    ],
    address: '12 rue de la Paix\n69002 Lyon',
    likes: { like: ['Jazz'], dislike: [], allergy: ['Arachides'], gift: ['Vinyle'] },
    tags: ['Escalade'],
    ...over,
  };
}

describe('module Amis : données', () => {
  let t: TestDatabase;
  let db: Db;
  let cipher: FieldCipher;

  beforeEach(async () => {
    t = await createTestDatabase();
    db = t.db;
    cipher = createFieldCipher(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]),
    );
  });

  it('crée une fiche complète et la relit', async () => {
    const id = await saveFriend(db, cipher, zoe());
    const detail = await getFriend(db, cipher, id);
    expect(detail?.input).toMatchObject({
      firstName: 'Zoé',
      lastName: 'Martin',
      city: { name: 'Lyon', country: 'FR', timezone: 'Europe/Paris' },
      groups: ['Promo 2012'],
      languages: ['français', 'anglais'],
      address: '12 rue de la Paix\n69002 Lyon',
      likes: { like: ['Jazz'], allergy: ['Arachides'], gift: ['Vinyle'], dislike: [] },
      tags: ['Escalade'],
    });
    // Contact vide ignoré, un seul préféré, ordre conservé.
    expect(detail?.input.contacts).toEqual([
      { type: 'whatsapp', value: '+33612345678', preferred: false },
      { type: 'email', value: 'zoe@exemple.fr', preferred: true },
    ]);
  });

  it('l’adresse est chiffrée dans la base', async () => {
    await saveFriend(db, cipher, zoe());
    const rows = t.raw.prepare('SELECT address_encrypted FROM postal_address').all() as {
      address_encrypted: string;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.address_encrypted).toMatch(/^v1:/);
    expect(rows[0]!.address_encrypted).not.toContain('Paix');
  });

  it('adresse illisible (autre clé) : signalée, le reste de la fiche s’affiche', async () => {
    const id = await saveFriend(db, cipher, zoe());
    const other = createFieldCipher(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]),
    );
    const detail = await getFriend(db, other, id);
    expect(detail?.addressUnreadable).toBe(true);
    expect(detail?.input.firstName).toBe('Zoé');
  });

  it('anniversaire → événement annuel + rappels J-7 et J le matin', async () => {
    await saveFriend(db, cipher, zoe());
    const events = await db.select().from(event);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      title: 'Anniversaire de Zoé Martin',
      startAt: '1990-12-24',
      rrule: 'FREQ=YEARLY',
      allDay: true,
      sourceModule: 'friends',
      entityType: 'person',
    });
    const due = remindersBetween(await loadReminderInputs(db), '2026-12-17', '2026-12-31');
    expect(due.map((d) => [d.day, d.slot, d.daysBefore])).toEqual([
      ['2026-12-17', 'morning', 7],
      ['2026-12-24', 'morning', 0],
    ]);
  });

  it('modifier l’anniversaire met à jour l’événement, le retirer le supprime', async () => {
    const id = await saveFriend(db, cipher, zoe());
    await saveFriend(
      db,
      cipher,
      zoe({ firstName: 'Zoë', birthday: { day: 29, month: 2, year: null } }),
      id,
    );
    let events = await db.select().from(event);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ title: 'Anniversaire de Zoë Martin', startAt: '2000-02-29' });
    expect((await db.select().from(reminder)).filter((r) => !r.deletedAt)).toHaveLength(2);

    await saveFriend(db, cipher, zoe({ birthday: null }), id);
    events = await db.select().from(event);
    expect(events[0]!.deletedAt).not.toBeNull();
    expect(await loadReminderInputs(db)).toEqual([]);

    // Le remettre recrée un événement.
    await saveFriend(db, cipher, zoe(), id);
    expect(await loadReminderInputs(db)).toHaveLength(2);
  });

  it('modifier : contacts, goûts, tags et adresse remplacés', async () => {
    const id = await saveFriend(db, cipher, zoe());
    await saveFriend(
      db,
      cipher,
      zoe({
        contacts: [{ type: 'phone', value: '0612', preferred: false }],
        likes: { like: [], dislike: ['Bruit'], allergy: [], gift: [] },
        tags: ['Voisins'],
        address: '',
      }),
      id,
    );
    const detail = await getFriend(db, cipher, id);
    expect(detail?.input.contacts).toEqual([{ type: 'phone', value: '0612', preferred: true }]);
    expect(detail?.input.likes.dislike).toEqual(['Bruit']);
    expect(detail?.input.likes.like).toEqual([]);
    expect(detail?.input.tags).toEqual(['Voisins']);
    expect(detail?.input.address).toBe('');
  });

  it('liste : ville, pays, groupes et tags ; un lieu partagé entre amis de la même ville', async () => {
    await saveFriend(db, cipher, zoe());
    await saveFriend(db, cipher, {
      ...emptyFriendInput(),
      firstName: 'Léa',
      city: { ...LYON, latitude: 45.751 },
    });
    await saveFriend(db, cipher, { ...emptyFriendInput(), firstName: 'Sans ville' });
    const list = await listFriends(db);
    expect(list.map((f) => [f.firstName, f.city, f.country, f.tags])).toEqual(
      expect.arrayContaining([
        ['Zoé', 'Lyon', 'FR', ['Escalade']],
        ['Léa', 'Lyon', 'FR', []],
        ['Sans ville', null, null, []],
      ]),
    );
    expect(await db.select().from(place)).toHaveLength(1);
  });

  it('corbeille : suppression, restauration, puis purge définitive en cascade', async () => {
    const id = await saveFriend(db, cipher, zoe());
    await addNote(db, id, 'Aime les surprises');
    await logInteraction(db, id, 'call', '2026-12-01');
    await deleteFriend(db, id, 1_000);
    expect(await listFriends(db)).toEqual([]);
    expect(await getFriend(db, cipher, id)).toBeNull();
    expect(await loadReminderInputs(db)).toEqual([]);

    await restore(db, 'person', id);
    const detail = await getFriend(db, cipher, id);
    expect(detail?.related.notes.map((n) => n.body)).toEqual(['Aime les surprises']);
    expect(await loadReminderInputs(db)).toHaveLength(2);

    await deleteFriend(db, id, 1_000);
    await purgeTrash(db, 1_000 + 31 * 86_400_000);
    for (const table of [
      'person',
      'friend_profile',
      'contact_method',
      'postal_address',
      'friend_like',
      'friend_move',
      'friend_interaction',
      'event',
      'reminder',
      'note',
    ]) {
      expect(t.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
  });

  it('doublons à l’import : même prénom + nom, casse ignorée', async () => {
    const id = await saveFriend(db, cipher, zoe());
    expect(await findByName(db, 'zoé', 'MARTIN')).toEqual([id]);
    expect(await findByName(db, 'Zoé', '')).toEqual([]);
  });

  it('le prénom est obligatoire', async () => {
    await expect(
      saveFriend(db, cipher, { ...emptyFriendInput(), firstName: '  ' }),
    ).rejects.toThrow(/prénom/);
  });
});
