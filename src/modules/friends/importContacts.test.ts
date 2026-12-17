import { describe, expect, it } from 'vitest';

import { createFieldCipher } from '../../core/crypto/fieldCipher';
import { createTestDatabase } from '../../core/db/testing';
import { loadReminderInputs } from '../../core/reminders/queries';
import { importContacts } from './importContacts';
import { findByName, getFriend } from './queries';
import { parseVCards } from './vcard';

describe('import de contacts', () => {
  it('crée les fiches choisies, avec anniversaire, contacts, adresse chiffrée et note', async () => {
    const { db } = await createTestDatabase();
    const cipher = createFieldCipher(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]),
    );
    const [contact] = parseVCards(
      [
        'BEGIN:VCARD',
        'N:Martin;Zoé',
        'TEL;type=pref:+33612345678',
        'ADR:;;12 rue de la Paix;Lyon;;69002;France',
        'BDAY:--05-12',
        'NOTE:Collègue de stage',
        'END:VCARD',
      ].join('\n'),
    );
    const city = {
      name: 'Lyon',
      country: 'FR',
      latitude: 45.75,
      longitude: 4.85,
      timezone: 'Europe/Paris',
    };
    const [id] = await importContacts(db, cipher, [{ contact: contact!, city, photoUri: null }]);

    const detail = await getFriend(db, cipher, id!);
    expect(detail?.input).toMatchObject({
      firstName: 'Zoé',
      lastName: 'Martin',
      birthday: { day: 12, month: 5, year: null },
      city: { name: 'Lyon', timezone: 'Europe/Paris' },
      contacts: [{ type: 'phone', value: '+33612345678', preferred: true }],
      address: '12 rue de la Paix\n69002 Lyon\nFrance',
    });
    expect(detail?.related.notes.map((n) => n.body)).toEqual(['Collègue de stage']);
    expect(await loadReminderInputs(db)).toHaveLength(2);
    expect(await findByName(db, 'Zoé', 'Martin')).toEqual([id]);
  });
});
