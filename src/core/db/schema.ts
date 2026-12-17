/**
 * Modèle de données commun, partagé par tous les modules.
 * Après toute modification : `npm run db:generate` pour créer la migration.
 *
 * Conventions :
 * - id : UUID v4 (texte) ; dates techniques en millisecondes epoch (entiers).
 * - deleted_at non nul = dans la corbeille (purge définitive après 30 jours).
 * - Liens génériques « entité liée » : (entity_type, entity_id), sans clé étrangère,
 *   pour pouvoir pointer vers n'importe quelle table, y compris celles des modules.
 */
import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
};

const id = text('id').primaryKey();

export const RELATIONS = ['friend', 'family', 'colleague', 'other'] as const;
export type Relation = (typeof RELATIONS)[number];

export const person = sqliteTable(
  'person',
  {
    id,
    firstName: text('first_name').notNull(),
    lastName: text('last_name'),
    nickname: text('nickname'),
    photoUri: text('photo_uri'),
    /** Anniversaire : jour et mois obligatoires ensemble, année facultative. */
    birthDay: integer('birth_day'),
    birthMonth: integer('birth_month'),
    birthYear: integer('birth_year'),
    notes: text('notes'),
    relation: text('relation', { enum: RELATIONS }).notNull().default('other'),
    ...timestamps,
  },
  (t) => [index('person_deleted_idx').on(t.deletedAt)],
);

export const place = sqliteTable(
  'place',
  {
    id,
    name: text('name').notNull(),
    address: text('address'),
    city: text('city'),
    country: text('country'),
    latitude: real('latitude'),
    longitude: real('longitude'),
    /** Fuseau IANA, ex. « Europe/Bucharest ». */
    timezone: text('timezone'),
    ...timestamps,
  },
  (t) => [index('place_deleted_idx').on(t.deletedAt)],
);

export const event = sqliteTable(
  'event',
  {
    id,
    title: text('title').notNull(),
    /**
     * Heure locale « murale » dans `timezone` : « YYYY-MM-DD » si all_day,
     * sinon « YYYY-MM-DDTHH:mm ». Une récurrence garde la même heure locale
     * quel que soit le changement d'heure.
     */
    startAt: text('start_at').notNull(),
    endAt: text('end_at'),
    allDay: integer('all_day', { mode: 'boolean' }).notNull().default(false),
    timezone: text('timezone').notNull(),
    /** Règle RFC 5545 sans « RRULE: », ex. « FREQ=YEARLY ». Null = ponctuel. */
    rrule: text('rrule'),
    /** Module d'origine (« core », « friends »…). */
    sourceModule: text('source_module').notNull().default('core'),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    ...timestamps,
  },
  (t) => [
    index('event_entity_idx').on(t.entityType, t.entityId),
    index('event_deleted_idx').on(t.deletedAt),
  ],
);

export const REMINDER_SLOTS = ['morning', 'afternoon'] as const;
export type ReminderSlot = (typeof REMINDER_SLOTS)[number];

export const reminder = sqliteTable(
  'reminder',
  {
    id,
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    /** Nombre de jours avant l'occurrence (0 = le jour même). */
    offsetDays: integer('offset_days').notNull().default(0),
    /** Créneau de notification : matin ou fin d'après-midi (pas d'heure précise). */
    slot: text('slot', { enum: REMINDER_SLOTS }).notNull().default('morning'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps,
  },
  (t) => [index('reminder_event_idx').on(t.eventId)],
);

export const document = sqliteTable(
  'document',
  {
    id,
    title: text('title').notNull(),
    uri: text('uri').notNull(),
    mimeType: text('mime_type'),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    /** Date du document (« YYYY-MM-DD »), pas sa date d'ajout. */
    date: text('date'),
    ...timestamps,
  },
  (t) => [
    index('document_entity_idx').on(t.entityType, t.entityId),
    index('document_deleted_idx').on(t.deletedAt),
  ],
);

export const tag = sqliteTable(
  'tag',
  {
    id,
    name: text('name').notNull(),
    color: text('color'),
    ...timestamps,
  },
  (t) => [uniqueIndex('tag_name_unique').on(sql`lower(${t.name})`)],
);

export const entityTag = sqliteTable(
  'entity_tag',
  {
    id,
    tagId: text('tag_id')
      .notNull()
      .references(() => tag.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('entity_tag_unique').on(t.tagId, t.entityType, t.entityId),
    index('entity_tag_entity_idx').on(t.entityType, t.entityId),
  ],
);

export const note = sqliteTable(
  'note',
  {
    id,
    body: text('body').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    ...timestamps,
  },
  (t) => [
    index('note_entity_idx').on(t.entityType, t.entityId),
    index('note_deleted_idx').on(t.deletedAt),
  ],
);

/** Tables qui passent par la corbeille, avec leur nom de type d'entité. */
export const TRASHABLE = {
  person,
  place,
  event,
  reminder,
  document,
  tag,
  entityTag,
  note,
} as const;
export type EntityType = 'person' | 'place' | 'event' | 'reminder' | 'document' | 'tag' | 'note';

export type Person = typeof person.$inferSelect;
export type Place = typeof place.$inferSelect;
export type Event = typeof event.$inferSelect;
export type Reminder = typeof reminder.$inferSelect;
export type Document = typeof document.$inferSelect;
export type Tag = typeof tag.$inferSelect;
export type EntityTag = typeof entityTag.$inferSelect;
export type Note = typeof note.$inferSelect;
