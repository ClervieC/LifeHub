/**
 * Accès aux données du module Amis. Un ami = une `person` (relation « friend »)
 * + son friend_profile, ses moyens de contact, son adresse chiffrée et ses goûts.
 */
import { and, asc, desc, eq, inArray, isNull, max } from 'drizzle-orm';

import type { FieldCipher } from '../../core/crypto/fieldCipher';
import { getRow, insertRow, newId, setEntityTags, updateRow } from '../../core/data/entities';
import { relatedEntities, type RelatedEntities } from '../../core/data/related';
import { softDelete } from '../../core/data/trash';
import {
  addDays,
  deviceTimeZone,
  parseLocal,
  todayIn,
  type LocalDate,
} from '../../core/dates/local';
import type { Db } from '../../core/db/client';
import { entityTag, event, note, person, place, reminder, tag } from '../../core/db/schema';
import type { Place } from '../../core/db/schema';
import { sortMoves } from './distance';
import {
  birthdayStart,
  birthdayTitle,
  displayName,
  type Birthday,
  type CityRef,
  type FriendInput,
  type FriendSummary,
} from './model';
import {
  contactMethod,
  friendInteraction,
  friendLike,
  friendMove,
  friendProfile,
  LIKE_KINDS,
  postalAddress,
  type ContactMethod,
  type FriendInteraction,
  type FriendProfile,
  type InteractionKind,
} from './schema';

/** Rappels d'anniversaire : J-7 (pour envoyer une carte) et le jour J, le matin. */
export const BIRTHDAY_REMINDER_OFFSETS = [7, 0] as const;

function birthdayOf(p: {
  birthDay: number | null;
  birthMonth: number | null;
  birthYear: number | null;
}): Birthday | null {
  return p.birthDay && p.birthMonth
    ? { day: p.birthDay, month: p.birthMonth, year: p.birthYear }
    : null;
}

// ---------------------------------------------------------------------------
// Lieux

/** Réutilise le lieu s'il existe déjà (même ville, même pays, à ~1 km près), sinon le crée. */
export async function findOrCreatePlace(db: Db, city: CityRef, now = Date.now()): Promise<Place> {
  const candidates = await db
    .select()
    .from(place)
    .where(
      and(eq(place.name, city.name), eq(place.country, city.country), isNull(place.deletedAt)),
    );
  const close = (a: number | null, b: number | null) =>
    a === null || b === null ? a === b : Math.abs(a - b) < 0.01;
  const existing = candidates.find(
    (p) => close(p.latitude, city.latitude) && close(p.longitude, city.longitude),
  );
  if (existing) return existing;
  return insertRow(
    db,
    place,
    {
      name: city.name,
      city: city.name,
      country: city.country,
      latitude: city.latitude,
      longitude: city.longitude,
      timezone: city.timezone,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Anniversaire → événement annuel + rappels

/**
 * Crée, met à jour ou supprime l'événement d'anniversaire d'une personne.
 * Renvoie l'id de l'événement (ou null s'il n'y a plus d'anniversaire).
 */
export async function syncBirthdayEvent(
  db: Db,
  personId: string,
  name: string,
  birthday: Birthday | null,
  eventId: string | null,
  now = Date.now(),
  timezone = deviceTimeZone(),
): Promise<string | null> {
  const current = eventId ? await getRow(db, event, eventId) : null;
  const alive = current && current.deletedAt === null ? current : null;

  if (!birthday) {
    if (alive) await softDelete(db, 'event', alive.id, now);
    return null;
  }

  const values = {
    title: birthdayTitle(name),
    startAt: birthdayStart(birthday),
    allDay: true,
    timezone,
    rrule: 'FREQ=YEARLY',
    sourceModule: 'friends',
    entityType: 'person',
    entityId: personId,
  };
  const row = alive
    ? (await updateRow(db, event, alive.id, values, now))!
    : await insertRow(db, event, values, now);

  const existing = await db
    .select({ offsetDays: reminder.offsetDays })
    .from(reminder)
    .where(and(eq(reminder.eventId, row.id), isNull(reminder.deletedAt)));
  for (const offsetDays of BIRTHDAY_REMINDER_OFFSETS) {
    if (!existing.some((r) => r.offsetDays === offsetDays)) {
      await insertRow(db, reminder, { eventId: row.id, offsetDays, slot: 'morning' }, now);
    }
  }
  return row.id;
}

// ---------------------------------------------------------------------------
// Enregistrement

/** Crée (id absent) ou met à jour une fiche complète. Renvoie l'id de la personne. */
export async function saveFriend(
  db: Db,
  cipher: FieldCipher,
  input: FriendInput,
  id?: string,
  now = Date.now(),
): Promise<string> {
  const firstName = input.firstName.trim();
  if (!firstName) throw new Error('Le prénom est obligatoire.');
  const personValues = {
    firstName,
    lastName: input.lastName.trim() || null,
    nickname: input.nickname.trim() || null,
    photoUri: input.photoUri,
    birthDay: input.birthday?.day ?? null,
    birthMonth: input.birthday?.month ?? null,
    birthYear: input.birthday?.year ?? null,
    relation: 'friend' as const,
  };

  let personId: string;
  if (id) {
    const updated = await updateRow(db, person, id, personValues, now);
    if (!updated) throw new Error('Fiche introuvable (dans la corbeille ?).');
    personId = id;
  } else {
    personId = (await insertRow(db, person, personValues, now)).id;
  }

  const cityPlace = input.city ? await findOrCreatePlace(db, input.city, now) : null;
  const [profile] = await db
    .select()
    .from(friendProfile)
    .where(eq(friendProfile.personId, personId));

  const birthdayEventId = await syncBirthdayEvent(
    db,
    personId,
    displayName({ firstName, lastName: personValues.lastName }),
    input.birthday,
    profile?.birthdayEventId ?? null,
    now,
  );

  const profileValues = {
    placeId: cityPlace?.id ?? null,
    howWeMet: input.howWeMet.trim() || null,
    metSince: input.metSince.trim() || null,
    groups: input.groups,
    languages: input.languages,
    birthdayEventId,
    contactEveryDays: input.contactEveryDays,
    updatedAt: now,
  };
  if (profile) {
    await db.update(friendProfile).set(profileValues).where(eq(friendProfile.personId, personId));
  } else {
    await db.insert(friendProfile).values({ personId, createdAt: now, ...profileValues });
  }
  if (cityPlace && cityPlace.id !== (profile?.placeId ?? null)) {
    await recordMove(db, personId, profile?.placeId ?? null, cityPlace.id, now);
  }

  // Contacts et goûts : on remplace la liste (petites listes, édition en un bloc).
  await db.delete(contactMethod).where(eq(contactMethod.personId, personId));
  const contacts = input.contacts.filter((c) => c.value.trim());
  const preferredIndex = Math.max(
    contacts.findIndex((c) => c.preferred),
    0,
  );
  if (contacts.length > 0) {
    await db.insert(contactMethod).values(
      contacts.map((c, position) => ({
        id: newId(),
        personId,
        type: c.type,
        value: c.value.trim(),
        preferred: position === preferredIndex,
        position,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  await db.delete(friendLike).where(eq(friendLike.personId, personId));
  const likes = LIKE_KINDS.flatMap((kind) =>
    input.likes[kind].map((text, position) => ({ kind, text, position })),
  ).filter((l) => l.text.trim());
  if (likes.length > 0) {
    await db.insert(friendLike).values(
      likes.map((l) => ({
        id: newId(),
        personId,
        kind: l.kind,
        text: l.text.trim(),
        position: l.position,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  const address = input.address.trim();
  if (address) {
    const values = {
      placeId: cityPlace?.id ?? null,
      addressEncrypted: await cipher.encrypt(address),
      updatedAt: now,
    };
    const [existing] = await db
      .select({ id: postalAddress.id })
      .from(postalAddress)
      .where(eq(postalAddress.personId, personId));
    if (existing) {
      await db.update(postalAddress).set(values).where(eq(postalAddress.id, existing.id));
    } else {
      await db.insert(postalAddress).values({ id: newId(), personId, createdAt: now, ...values });
    }
  } else {
    await db.delete(postalAddress).where(eq(postalAddress.personId, personId));
  }

  await setEntityTags(db, 'person', personId, input.tags, now);
  return personId;
}

/** Met la fiche à la corbeille (avec son anniversaire, ses notes… restaurables 30 jours). */
export function deleteFriend(db: Db, id: string, now = Date.now()) {
  return softDelete(db, 'person', id, now);
}

export function addNote(db: Db, personId: string, body: string, now = Date.now()) {
  return insertRow(db, note, { body: body.trim(), entityType: 'person', entityId: personId }, now);
}

// ---------------------------------------------------------------------------
// Lecture

async function tagsByPerson(db: Db, ids: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({ entityId: entityTag.entityId, name: tag.name })
    .from(entityTag)
    .innerJoin(tag, eq(tag.id, entityTag.tagId))
    .where(
      and(
        eq(entityTag.entityType, 'person'),
        inArray(entityTag.entityId, ids),
        isNull(entityTag.deletedAt),
        isNull(tag.deletedAt),
      ),
    );
  for (const r of rows) map.set(r.entityId, [...(map.get(r.entityId) ?? []), r.name]);
  return map;
}

/** Tous les amis (hors corbeille), pour la liste, la carte et « Ça fait longtemps ». */
export async function listFriends(db: Db): Promise<FriendSummary[]> {
  const rows = await db
    .select({ person, profile: friendProfile, place })
    .from(person)
    .leftJoin(friendProfile, eq(friendProfile.personId, person.id))
    .leftJoin(place, eq(place.id, friendProfile.placeId))
    .where(and(eq(person.relation, 'friend'), isNull(person.deletedAt)));
  const [tags, lastContacts] = await Promise.all([
    tagsByPerson(
      db,
      rows.map((r) => r.person.id),
    ),
    db
      .select({ personId: friendInteraction.personId, last: max(friendInteraction.onDate) })
      .from(friendInteraction)
      .groupBy(friendInteraction.personId),
  ]);
  const lastByPerson = new Map(lastContacts.map((r) => [r.personId, r.last]));
  return rows.map(({ person: p, profile, place: city }) => ({
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    nickname: p.nickname,
    photoUri: p.photoUri,
    birthday: birthdayOf(p),
    city: city?.name ?? null,
    country: city?.country ?? null,
    timezone: city?.timezone ?? null,
    latitude: city?.latitude ?? null,
    longitude: city?.longitude ?? null,
    groups: profile?.groups ?? [],
    tags: (tags.get(p.id) ?? []).sort((a, b) => a.localeCompare(b)),
    contactEveryDays: profile?.contactEveryDays ?? null,
    lastContact: lastByPerson.get(p.id) ?? null,
  }));
}

export interface FriendDetail {
  id: string;
  input: FriendInput;
  profile: FriendProfile | null;
  contacts: ContactMethod[];
  /** L'adresse n'a pas pu être déchiffrée (clé perdue). */
  addressUnreadable: boolean;
  related: RelatedEntities;
  /** Frise des déménagements, du plus ancien à la ville actuelle. */
  moves: MoveEntry[];
  /** Dernières nouvelles, les plus récentes d'abord. */
  interactions: FriendInteraction[];
  createdAt: number;
}

/** Fiche complète (adresse déchiffrée), ou null si absente / dans la corbeille. */
export async function getFriend(
  db: Db,
  cipher: FieldCipher,
  id: string,
): Promise<FriendDetail | null> {
  const [row] = await db
    .select({ person, profile: friendProfile, place })
    .from(person)
    .leftJoin(friendProfile, eq(friendProfile.personId, person.id))
    .leftJoin(place, eq(place.id, friendProfile.placeId))
    .where(and(eq(person.id, id), isNull(person.deletedAt)));
  if (!row) return null;
  const { person: p, profile, place: city } = row;

  const [contacts, likes, [address], tags, related] = await Promise.all([
    db
      .select()
      .from(contactMethod)
      .where(eq(contactMethod.personId, id))
      .orderBy(asc(contactMethod.position)),
    db
      .select()
      .from(friendLike)
      .where(eq(friendLike.personId, id))
      .orderBy(asc(friendLike.position)),
    db.select().from(postalAddress).where(eq(postalAddress.personId, id)),
    tagsByPerson(db, [id]),
    relatedEntities(db, 'person', id),
  ]);
  const [moves, interactions] = await Promise.all([
    listMoves(db, id, profile?.placeId ?? null),
    listInteractions(db, id),
  ]);

  let addressText = '';
  let addressUnreadable = false;
  if (address) {
    try {
      addressText = await cipher.decrypt(address.addressEncrypted);
    } catch {
      addressUnreadable = true;
    }
  }

  const input: FriendInput = {
    firstName: p.firstName,
    lastName: p.lastName ?? '',
    nickname: p.nickname ?? '',
    photoUri: p.photoUri,
    birthday: birthdayOf(p),
    city: city
      ? {
          name: city.name,
          country: city.country ?? '',
          latitude: city.latitude,
          longitude: city.longitude,
          timezone: city.timezone,
        }
      : null,
    groups: profile?.groups ?? [],
    languages: profile?.languages ?? [],
    howWeMet: profile?.howWeMet ?? '',
    metSince: profile?.metSince ?? '',
    contacts: contacts.map((c) => ({ type: c.type, value: c.value, preferred: c.preferred })),
    address: addressText,
    likes: {
      like: likes.filter((l) => l.kind === 'like').map((l) => l.text),
      dislike: likes.filter((l) => l.kind === 'dislike').map((l) => l.text),
      allergy: likes.filter((l) => l.kind === 'allergy').map((l) => l.text),
      gift: likes.filter((l) => l.kind === 'gift').map((l) => l.text),
    },
    tags: (tags.get(id) ?? []).sort((a, b) => a.localeCompare(b)),
    contactEveryDays: profile?.contactEveryDays ?? null,
  };

  return {
    id,
    input,
    profile: profile ?? null,
    contacts,
    addressUnreadable,
    related,
    moves,
    interactions,
    createdAt: p.createdAt,
  };
}

/** Amis avec le même prénom + nom (pour signaler les doublons à l'import). */
export async function findByName(db: Db, firstName: string, lastName: string): Promise<string[]> {
  const rows = await db
    .select({ id: person.id, firstName: person.firstName, lastName: person.lastName })
    .from(person)
    .where(and(eq(person.relation, 'friend'), isNull(person.deletedAt)));
  const key = (a: string, b: string | null) => `${a} ${b ?? ''}`.trim().toLowerCase();
  return rows
    .filter((r) => key(r.firstName, r.lastName) === key(firstName, lastName))
    .map((r) => r.id);
}

// ---------------------------------------------------------------------------
// Déménagements

export interface MoveEntry {
  /** null : ligne implicite (ville actuelle d'une fiche créée avant l'historique). */
  id: string | null;
  placeId: string;
  city: string;
  country: string | null;
  movedOn: string | null;
  createdAt: number;
  /** Ville actuelle (dernière arrivée dans la ville de la fiche). */
  current: boolean;
}

/** Mois en cours (« YYYY-MM ») dans le fuseau de l'appareil. */
function currentMonth(now: number): string {
  return todayIn(deviceTimeZone(), new Date(now)).slice(0, 7);
}

/**
 * Changement de ville : on garde la trace de l'ancienne (date inconnue si elle n'y était pas)
 * et on note l'arrivée dans la nouvelle ce mois-ci. Pour une première ville, date inconnue.
 */
async function recordMove(
  db: Db,
  personId: string,
  fromPlaceId: string | null,
  toPlaceId: string,
  now: number,
) {
  const existing = sortMoves(
    await db.select().from(friendMove).where(eq(friendMove.personId, personId)),
  );
  const rows: { placeId: string; movedOn: string | null }[] = [];
  if (fromPlaceId && !existing.some((m) => m.placeId === fromPlaceId)) {
    rows.push({ placeId: fromPlaceId, movedOn: null });
  }
  if (existing.at(-1)?.placeId !== toPlaceId) {
    rows.push({ placeId: toPlaceId, movedOn: fromPlaceId ? currentMonth(now) : null });
  }
  if (rows.length > 0) {
    await db
      .insert(friendMove)
      .values(rows.map((r) => ({ id: newId(), personId, ...r, createdAt: now, updatedAt: now })));
  }
}

export async function listMoves(
  db: Db,
  personId: string,
  currentPlaceId: string | null,
): Promise<MoveEntry[]> {
  const rows = await db
    .select({ move: friendMove, place })
    .from(friendMove)
    .innerJoin(place, eq(place.id, friendMove.placeId))
    .where(eq(friendMove.personId, personId));
  const entries: MoveEntry[] = sortMoves(
    rows.map(({ move, place: p }) => ({
      id: move.id,
      placeId: move.placeId,
      city: p.name,
      country: p.country,
      movedOn: move.movedOn,
      createdAt: move.createdAt,
      current: false,
    })),
  );
  if (currentPlaceId) {
    const lastIndex = entries.findLastIndex((e) => e.placeId === currentPlaceId);
    if (lastIndex >= 0) {
      entries[lastIndex]!.current = true;
    } else {
      const [p] = await db.select().from(place).where(eq(place.id, currentPlaceId));
      if (p) {
        entries.push({
          id: null,
          placeId: p.id,
          city: p.name,
          country: p.country,
          movedOn: null,
          createdAt: 0,
          current: true,
        });
      }
    }
  }
  return entries;
}

/** Ajoute une ville passée à la frise (ne change pas la ville actuelle). */
export async function addMove(
  db: Db,
  personId: string,
  city: CityRef,
  movedOn: string | null,
  now = Date.now(),
) {
  const p = await findOrCreatePlace(db, city, now);
  await db
    .insert(friendMove)
    .values({ id: newId(), personId, placeId: p.id, movedOn, createdAt: now, updatedAt: now });
}

/** Date une étape de la frise (la ligne implicite de la ville actuelle est alors créée). */
export async function setMoveDate(
  db: Db,
  personId: string,
  move: { id: string | null; placeId: string },
  movedOn: string | null,
  now = Date.now(),
) {
  if (move.id) {
    await db.update(friendMove).set({ movedOn, updatedAt: now }).where(eq(friendMove.id, move.id));
  } else {
    await db.insert(friendMove).values({
      id: newId(),
      personId,
      placeId: move.placeId,
      movedOn,
      createdAt: now,
      updatedAt: now,
    });
  }
}

export async function deleteMove(db: Db, id: string) {
  await db.delete(friendMove).where(eq(friendMove.id, id));
}

// ---------------------------------------------------------------------------
// Dernières nouvelles

export async function logInteraction(
  db: Db,
  personId: string,
  kind: InteractionKind,
  onDate: LocalDate = todayIn(deviceTimeZone()),
  now = Date.now(),
) {
  parseLocal(onDate); // lève une erreur si la date est mal formée
  await db
    .insert(friendInteraction)
    .values({ id: newId(), personId, kind, onDate, createdAt: now, updatedAt: now });
}

export function listInteractions(db: Db, personId: string, limit = 10) {
  return db
    .select()
    .from(friendInteraction)
    .where(eq(friendInteraction.personId, personId))
    .orderBy(desc(friendInteraction.onDate), desc(friendInteraction.createdAt))
    .limit(limit);
}

export async function deleteInteraction(db: Db, id: string) {
  await db.delete(friendInteraction).where(eq(friendInteraction.id, id));
}

// ---------------------------------------------------------------------------
// Rappel hebdomadaire « Ça fait longtemps »

/** Repère de l'événement hebdo (un seul par compte, sans entité liée). */
export const CATCH_UP_ENTITY = 'friends_catch_up';
/** Texte neutre : aucun nom ne quitte l'appareil, même chiffré. */
export const CATCH_UP_TITLE = 'Donner des nouvelles à des amis';

async function catchUpEvent(db: Db) {
  const [row] = await db
    .select()
    .from(event)
    .where(
      and(
        eq(event.sourceModule, 'friends'),
        eq(event.entityType, CATCH_UP_ENTITY),
        isNull(event.deletedAt),
      ),
    );
  return row ?? null;
}

export async function isCatchUpReminderOn(db: Db): Promise<boolean> {
  const ev = await catchUpEvent(db);
  if (!ev) return false;
  const [active] = await db
    .select({ id: reminder.id })
    .from(reminder)
    .where(and(eq(reminder.eventId, ev.id), eq(reminder.active, true), isNull(reminder.deletedAt)));
  return !!active;
}

/** Dimanche suivant (ou aujourd'hui si dimanche). */
export function nextSunday(today: LocalDate): LocalDate {
  const w = parseLocal(today);
  const weekday = new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay();
  return addDays(today, (7 - weekday) % 7);
}

/**
 * Active / désactive le rappel du dimanche en fin d'après-midi.
 * Modèle commun : un event hebdomadaire + un reminder (désactivé plutôt que supprimé).
 */
export async function setCatchUpReminder(
  db: Db,
  enabled: boolean,
  now = Date.now(),
  timezone = deviceTimeZone(),
) {
  let ev = await catchUpEvent(db);
  if (!ev) {
    if (!enabled) return;
    ev = await insertRow(
      db,
      event,
      {
        title: CATCH_UP_TITLE,
        startAt: nextSunday(todayIn(timezone, new Date(now))),
        allDay: true,
        timezone,
        rrule: 'FREQ=WEEKLY',
        sourceModule: 'friends',
        entityType: CATCH_UP_ENTITY,
        entityId: null,
      },
      now,
    );
  }
  const reminders = await db
    .select()
    .from(reminder)
    .where(and(eq(reminder.eventId, ev.id), isNull(reminder.deletedAt)));
  if (reminders.length === 0) {
    if (enabled) {
      await insertRow(db, reminder, { eventId: ev.id, offsetDays: 0, slot: 'afternoon' }, now);
    }
    return;
  }
  for (const r of reminders) await updateRow(db, reminder, r.id, { active: enabled }, now);
}
