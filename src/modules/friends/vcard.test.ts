import { describe, expect, it } from 'vitest';

import { fromPickedContact, parseVCardDate, parseVCards } from './vcard';

// Export iPhone typique (vCard 3.0, groupes « item1. », photo repliée sur plusieurs lignes).
const IPHONE = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'PRODID:-//Apple Inc.//iPhone OS 18.0//EN',
  'N:Martin;Zoé;;;',
  'FN:Zoé Martin',
  'NICKNAME:Zozo',
  'TEL;type=CELL;type=VOICE;type=pref:+33 6 12 34 56 78',
  'TEL;type=HOME;type=VOICE:+33 4 78 00 00 00',
  'EMAIL;type=INTERNET;type=HOME;type=pref:zoe@exemple.fr',
  'item1.ADR;type=HOME;type=pref:;;12 rue de la Paix\\nBât. B;Lyon;;69002;France',
  'item1.X-ABADR:fr',
  'BDAY;X-APPLE-OMIT-YEAR=1604:1604-05-12',
  'X-SOCIALPROFILE;type=instagram;x-user=zoe.martin:http://instagram.com/zoe.martin',
  'NOTE:Rencontrée en stage\\, à Lyon',
  'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgAB',
  ' AQAAAQABAAD',
  'END:VCARD',
].join('\r\n');

describe('parseVCards', () => {
  it('lit un export iPhone', () => {
    const [c] = parseVCards(IPHONE);
    expect(c).toMatchObject({
      firstName: 'Zoé',
      lastName: 'Martin',
      nickname: 'Zozo',
      birthday: { day: 12, month: 5, year: null },
      city: 'Lyon',
      country: 'France',
      address: '12 rue de la Paix\nBât. B\n69002 Lyon\nFrance',
      note: 'Rencontrée en stage, à Lyon',
      photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD',
    });
    expect(c!.contacts).toEqual([
      { type: 'phone', value: '+33 6 12 34 56 78', preferred: true },
      { type: 'phone', value: '+33 4 78 00 00 00', preferred: false },
      { type: 'email', value: 'zoe@exemple.fr', preferred: false },
      { type: 'instagram', value: '@zoe.martin', preferred: false },
    ]);
  });

  it('plusieurs fiches dans un fichier, FN seul, vCard 4.0', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:4.0',
      'FN:Ana Maria Popescu',
      'BDAY:--0229',
      'EMAIL:ana@exemple.ro',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Dupont;Marie',
      'BDAY:1990-01-31',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'ORG:Sans nom',
      'END:VCARD',
    ].join('\n');
    const cards = parseVCards(text);
    expect(cards.map((c) => [c.firstName, c.lastName])).toEqual([
      ['Ana', 'Maria Popescu'],
      ['Marie', 'Dupont'],
    ]);
    expect(cards[0]!.birthday).toEqual({ day: 29, month: 2, year: null });
    expect(cards[1]!.birthday).toEqual({ day: 31, month: 1, year: 1990 });
  });

  it('vCard 2.1 (Android) en quoted-printable', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:L=C3=A9a;Andr=C3=A9e;;;',
      'TEL;CELL:+40721234567',
      'END:VCARD',
    ].join('\r\n');
    const [c] = parseVCards(text);
    expect(c).toMatchObject({ firstName: 'Andrée', lastName: 'Léa' });
    expect(c!.contacts).toEqual([{ type: 'phone', value: '+40721234567', preferred: true }]);
  });

  it('fichier vide ou invalide', () => {
    expect(parseVCards('')).toEqual([]);
    expect(parseVCards('bonjour')).toEqual([]);
  });
});

describe('parseVCardDate', () => {
  it.each([
    ['19900512', { day: 12, month: 5, year: 1990 }],
    ['1990-05-12T00:00:00Z', { day: 12, month: 5, year: 1990 }],
    ['--05-12', { day: 12, month: 5, year: null }],
  ])('%s', (input, expected) => expect(parseVCardDate(input)).toEqual(expected));

  it('illisible → null', () => expect(parseVCardDate('mai')).toBeNull());
});

describe('fromPickedContact (Contact Picker, Chrome Android)', () => {
  it('convertit nom, téléphones, mails et adresse', () => {
    expect(
      fromPickedContact({
        name: ['Ana Maria Popescu'],
        tel: ['+40 721 234 567'],
        email: ['ana@exemple.ro'],
        address: [
          {
            addressLine: ['Str. Lipscani 1'],
            city: 'Bucureşti',
            postalCode: '030031',
            country: 'RO',
          },
        ],
      }),
    ).toMatchObject({
      firstName: 'Ana',
      lastName: 'Maria Popescu',
      contacts: [
        { type: 'phone', value: '+40 721 234 567', preferred: true },
        { type: 'email', value: 'ana@exemple.ro', preferred: false },
      ],
      address: 'Str. Lipscani 1\n030031 Bucureşti\nRO',
      city: 'Bucureşti',
    });
  });

  it('sans nom → ignoré', () => {
    expect(fromPickedContact({ tel: ['+33600000000'] })).toBeNull();
  });
});
