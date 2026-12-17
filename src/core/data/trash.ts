/**
 * Corbeille : suppression douce, restauration, purge après 30 jours.
 *
 * Supprimer une entité met aussi à la corbeille ce qui lui appartient
 * (événements et leurs rappels, notes, documents, liens d'étiquettes),
 * avec le MÊME horodatage. La restauration remet exactement ces lignes-là,
 * et pas celles supprimées séparément avant.
 */
import { and, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

import type { Db } from '../db/client';
import { document, entityTag, event, note, reminder, tag, type EntityType } from '../db/schema';
import { TABLES } from './entities';

export const TRASH_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

type T = typeof note; // forme commune (id, deleted_at, updated_at) pour les requêtes génériques

async function setDeleted(
  db: Db,
  table: T,
  where: ReturnType<typeof and>,
  value: number | null,
  now: number,
) {
  await db.update(table).set({ deletedAt: value, updatedAt: now }).where(where);
}

/** Événements possédés par une entité (hors corbeille ou supprimés à `at`). */
async function ownedEventIds(db: Db, type: EntityType, id: string, at: number | null) {
  const rows = await db
    .select({ id: event.id })
    .from(event)
    .where(
      and(
        eq(event.entityType, type),
        eq(event.entityId, id),
        at === null ? isNull(event.deletedAt) : eq(event.deletedAt, at),
      ),
    );
  return rows.map((r) => r.id);
}

/**
 * Applique `value` (horodatage ou null) aux lignes possédées par l'entité
 * dont l'état actuel est `current` (null = vivantes, nombre = supprimées à cet instant).
 */
async function cascade(
  db: Db,
  type: EntityType,
  id: string,
  current: number | null,
  value: number | null,
  now: number,
) {
  const state = (col: SQLiteColumn) => (current === null ? isNull(col) : eq(col, current));

  if (type === 'event') {
    await setDeleted(
      db,
      reminder as unknown as T,
      and(eq(reminder.eventId, id), state(reminder.deletedAt)),
      value,
      now,
    );
  }
  if (type === 'tag') {
    await setDeleted(
      db,
      entityTag as unknown as T,
      and(eq(entityTag.tagId, id), state(entityTag.deletedAt)),
      value,
      now,
    );
    return;
  }
  if (type === 'reminder') return;

  const events = await ownedEventIds(db, type, id, current);
  if (events.length > 0) {
    await setDeleted(
      db,
      reminder as unknown as T,
      and(inArray(reminder.eventId, events), state(reminder.deletedAt)),
      value,
      now,
    );
    await setDeleted(db, event as unknown as T, inArray(event.id, events), value, now);
  }
  for (const table of [note, document, entityTag] as unknown as T[]) {
    await setDeleted(
      db,
      table,
      and(eq(table.entityType, type), eq(table.entityId, id), state(table.deletedAt)),
      value,
      now,
    );
  }
}

/** Met une entité (et ce qu'elle possède) à la corbeille. */
export async function softDelete(db: Db, type: EntityType, id: string, now: number = Date.now()) {
  const table = TABLES[type] as unknown as T;
  const [row] = await db.select({ deletedAt: table.deletedAt }).from(table).where(eq(table.id, id));
  if (!row || row.deletedAt !== null) return false;
  await setDeleted(db, table, eq(table.id, id), now, now);
  await cascade(db, type, id, null, now, now);
  return true;
}

/** Sort une entité de la corbeille, avec ce qui avait été supprimé en même temps qu'elle. */
export async function restore(db: Db, type: EntityType, id: string, now: number = Date.now()) {
  const table = TABLES[type] as unknown as T;
  const [row] = await db.select({ deletedAt: table.deletedAt }).from(table).where(eq(table.id, id));
  if (!row || row.deletedAt === null) return false;
  const deletedAt = row.deletedAt;
  await setDeleted(db, table, eq(table.id, id), null, now);
  await cascade(db, type, id, deletedAt, null, now);
  return true;
}

/** Supprime définitivement ce qui est dans la corbeille depuis plus de 30 jours. */
export async function purgeTrash(
  db: Db,
  now: number = Date.now(),
  retentionDays = TRASH_RETENTION_DAYS,
): Promise<number> {
  const cutoff = now - retentionDays * DAY_MS;
  // Enfants d'abord, même si les clés étrangères suppriment aussi en cascade.
  const order = [entityTag, reminder, note, document, event, tag, TABLES.place, TABLES.person];
  let purged = 0;
  for (const table of order as unknown as T[]) {
    const rows = await db
      .delete(table)
      .where(and(isNotNull(table.deletedAt), lte(table.deletedAt, cutoff)))
      .returning({ id: table.id });
    purged += rows.length;
  }
  return purged;
}

export interface TrashItem {
  type: EntityType;
  id: string;
  label: string;
  deletedAt: number;
}

/**
 * Contenu de la corbeille : uniquement les entités supprimées « à la main »,
 * pas celles emportées par la suppression de leur propriétaire.
 */
export async function listTrash(db: Db): Promise<TrashItem[]> {
  const items: (TrashItem & { owner: string | null })[] = [];
  const labels: Record<EntityType, (row: Record<string, unknown>) => string> = {
    person: (r) => [r.firstName, r.lastName].filter(Boolean).join(' '),
    place: (r) => String(r.name),
    event: (r) => String(r.title),
    reminder: () => 'Rappel',
    document: (r) => String(r.title),
    tag: (r) => `#${String(r.name)}`,
    note: (r) => String(r.body).slice(0, 60),
  };
  const deleted = new Map<string, number>(); // « type:id » → deletedAt

  for (const type of Object.keys(TABLES) as EntityType[]) {
    const table = TABLES[type] as unknown as T;
    const rows = (await db.select().from(table).where(isNotNull(table.deletedAt))) as Record<
      string,
      unknown
    >[];
    for (const row of rows) {
      deleted.set(`${type}:${String(row.id)}`, row.deletedAt as number);
      items.push({
        type,
        id: String(row.id),
        label: labels[type](row),
        deletedAt: row.deletedAt as number,
        owner: ownerKey(type, row),
      });
    }
  }

  return items
    .filter((item) => item.owner === null || deleted.get(item.owner) !== item.deletedAt)
    .map(({ type, id, label, deletedAt }) => ({ type, id, label, deletedAt }))
    .sort((a, b) => b.deletedAt - a.deletedAt);
}

function ownerKey(type: EntityType, row: Record<string, unknown>): string | null {
  if (type === 'reminder') return `event:${String(row.eventId)}`;
  if (row.entityType && row.entityId) return `${String(row.entityType)}:${String(row.entityId)}`;
  return null;
}

/** Pour les écrans : l'entité est-elle dans la corbeille ? */
export async function isTrashed(db: Db, type: EntityType, id: string): Promise<boolean> {
  const table = TABLES[type] as unknown as T;
  const [row] = await db.select({ deletedAt: table.deletedAt }).from(table).where(eq(table.id, id));
  return !!row && row.deletedAt !== null;
}
