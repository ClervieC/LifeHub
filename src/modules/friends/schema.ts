/**
 * Tables du module Amis. Elles complètent `person` (modèle commun) sans la dupliquer.
 *
 * Elles n'ont pas de deleted_at : elles font partie de la fiche de la personne.
 * Personne dans la corbeille → fiche masquée ; personne purgée → ces lignes partent
 * avec elle (clés étrangères ON DELETE CASCADE).
 */
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

import { event, person, place } from '../../core/db/schema';

const timestamps = {
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
};

const personId = () =>
  text('person_id')
    .notNull()
    .references(() => person.id, { onDelete: 'cascade' });

export const friendProfile = sqliteTable('friend_profile', {
  personId: personId().primaryKey(),
  /** Ville actuelle (lat/lng/fuseau dans place). */
  placeId: text('place_id').references(() => place.id, { onDelete: 'set null' }),
  howWeMet: text('how_we_met'),
  /** Depuis quand on se connaît, texte libre (« 2015 », « lycée »). */
  metSince: text('met_since'),
  groups: text('groups', { mode: 'json' }).$type<string[]>().notNull().default([]),
  languages: text('languages', { mode: 'json' }).$type<string[]>().notNull().default([]),
  /** Événement annuel d'anniversaire géré automatiquement. */
  birthdayEventId: text('birthday_event_id').references(() => event.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const CONTACT_TYPES = [
  'whatsapp',
  'instagram',
  'email',
  'phone',
  'discord',
  'other',
] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export const contactMethod = sqliteTable(
  'contact_method',
  {
    id: text('id').primaryKey(),
    personId: personId(),
    type: text('type', { enum: CONTACT_TYPES }).notNull(),
    value: text('value').notNull(),
    preferred: integer('preferred', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('contact_method_person_idx').on(t.personId)],
);

export const postalAddress = sqliteTable(
  'postal_address',
  {
    id: text('id').primaryKey(),
    personId: personId(),
    placeId: text('place_id').references(() => place.id, { onDelete: 'set null' }),
    /** Adresse complète, CHIFFRÉE (src/core/crypto/fieldCipher.ts). */
    addressEncrypted: text('address_encrypted').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('postal_address_person_unique').on(t.personId)],
);

export const LIKE_KINDS = ['like', 'dislike', 'allergy', 'gift'] as const;
export type LikeKind = (typeof LIKE_KINDS)[number];

export const friendLike = sqliteTable(
  'friend_like',
  {
    id: text('id').primaryKey(),
    personId: personId(),
    kind: text('kind', { enum: LIKE_KINDS }).notNull(),
    text: text('text').notNull(),
    position: integer('position').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('friend_like_person_idx').on(t.personId)],
);

export type FriendProfile = typeof friendProfile.$inferSelect;
export type ContactMethod = typeof contactMethod.$inferSelect;
export type FriendLike = typeof friendLike.$inferSelect;
