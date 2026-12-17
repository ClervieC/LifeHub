/**
 * Import de contacts choisis à la main (jamais en masse automatique) vers des fiches Amis.
 */
import type { FieldCipher } from '../../core/crypto/fieldCipher';
import type { Db } from '../../core/db/client';
import { emptyFriendInput, type CityRef, type FriendInput } from './model';
import { addNote, saveFriend } from './queries';
import type { ImportedContact } from './vcard';

export function importedToInput(
  contact: ImportedContact,
  city: CityRef | null,
  photoUri: string | null,
): FriendInput {
  return {
    ...emptyFriendInput(),
    firstName: contact.firstName,
    lastName: contact.lastName,
    nickname: contact.nickname,
    photoUri,
    birthday: contact.birthday,
    city,
    contacts: contact.contacts,
    address: contact.address,
  };
}

export interface ImportItem {
  contact: ImportedContact;
  city: CityRef | null;
  /** Photo déjà réduite (data URL), ou null. */
  photoUri: string | null;
}

/** Crée une fiche par contact. Renvoie les ids créés. */
export async function importContacts(
  db: Db,
  cipher: FieldCipher,
  items: readonly ImportItem[],
  now = Date.now(),
): Promise<string[]> {
  const ids: string[] = [];
  for (const item of items) {
    const id = await saveFriend(
      db,
      cipher,
      importedToInput(item.contact, item.city, item.photoUri),
      undefined,
      now,
    );
    if (item.contact.note.trim()) await addNote(db, id, item.contact.note, now);
    ids.push(id);
  }
  return ids;
}
