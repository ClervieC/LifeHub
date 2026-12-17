/**
 * Création et mise à jour génériques des entités communes.
 * Toutes les tables partagent id / created_at / updated_at / deleted_at.
 */
import { and, eq, isNull } from 'drizzle-orm';

import type { Db } from '../db/client';
import {
  document,
  entityTag,
  event,
  note,
  person,
  place,
  reminder,
  tag,
  type EntityType,
} from '../db/schema';

export const TABLES = {
  person,
  place,
  event,
  reminder,
  document,
  tag,
  note,
} as const;

export type Tables = typeof TABLES;
type AnyTable = Tables[EntityType] | typeof entityTag;
type Managed = 'id' | 'createdAt' | 'updatedAt' | 'deletedAt';

export type NewRow<T extends AnyTable> = Omit<T['$inferInsert'], Managed>;
export type Row<T extends AnyTable> = T['$inferSelect'];

export function newId(): string {
  return crypto.randomUUID();
}

/** Insère une ligne et renvoie la ligne complète. */
export async function insertRow<T extends AnyTable>(
  db: Db,
  table: T,
  values: NewRow<T>,
  now: number = Date.now(),
): Promise<Row<T>> {
  const row = { ...values, id: newId(), createdAt: now, updatedAt: now, deletedAt: null };
  const [inserted] = await db
    .insert(table as typeof person)
    .values(row as typeof person.$inferInsert)
    .returning();
  return inserted as Row<T>;
}

/** Met à jour une ligne (hors corbeille) et renvoie la ligne à jour, ou null. */
export async function updateRow<T extends AnyTable>(
  db: Db,
  table: T,
  id: string,
  values: Partial<NewRow<T>>,
  now: number = Date.now(),
): Promise<Row<T> | null> {
  const t = table as typeof person;
  const [updated] = await db
    .update(t)
    .set({ ...values, updatedAt: now } as Partial<typeof person.$inferInsert>)
    .where(and(eq(t.id, id), isNull(t.deletedAt)))
    .returning();
  return (updated as Row<T> | undefined) ?? null;
}

/** Lignes hors corbeille d'une table, les plus récentes d'abord. */
export async function listRows<T extends AnyTable>(
  db: Db,
  table: T,
  limit = 100,
): Promise<Row<T>[]> {
  const t = table as typeof person;
  const rows = await db.select().from(t).where(isNull(t.deletedAt)).limit(limit);
  return (rows as Row<T>[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getRow<T extends AnyTable>(
  db: Db,
  table: T,
  id: string,
): Promise<Row<T> | null> {
  const t = table as typeof person;
  const [row] = await db.select().from(t).where(eq(t.id, id));
  return (row as Row<T> | undefined) ?? null;
}

/** Remplace les étiquettes d'une entité par `names` (ajoute les nouvelles, retire les autres). */
export async function setEntityTags(
  db: Db,
  entityType: EntityType,
  entityId: string,
  names: readonly string[],
  now: number = Date.now(),
): Promise<void> {
  const wanted = new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const links = await db
    .select({ id: entityTag.id, name: tag.name })
    .from(entityTag)
    .innerJoin(tag, eq(tag.id, entityTag.tagId))
    .where(
      and(
        eq(entityTag.entityType, entityType),
        eq(entityTag.entityId, entityId),
        isNull(entityTag.deletedAt),
      ),
    );
  for (const link of links) {
    if (!wanted.has(link.name.toLowerCase())) {
      await db
        .update(entityTag)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(entityTag.id, link.id));
    }
  }
  for (const name of names) {
    if (name.trim()) await tagEntity(db, entityType, entityId, name, now);
  }
}

/** Ajoute une étiquette (créée si besoin, insensible à la casse) à une entité. */
export async function tagEntity(
  db: Db,
  entityType: EntityType,
  entityId: string,
  tagName: string,
  now: number = Date.now(),
): Promise<void> {
  const name = tagName.trim();
  const all = await db.select().from(tag).where(isNull(tag.deletedAt));
  const existing = all.find((t) => t.name.toLowerCase() === name.toLowerCase());
  const tagRow = existing ?? (await insertRow(db, tag, { name }, now));
  const links = await db
    .select()
    .from(entityTag)
    .where(
      and(
        eq(entityTag.tagId, tagRow.id),
        eq(entityTag.entityType, entityType),
        eq(entityTag.entityId, entityId),
      ),
    );
  if (links.length === 0) {
    await insertRow(db, entityTag, { tagId: tagRow.id, entityType, entityId }, now);
  } else if (links[0]!.deletedAt !== null) {
    await db
      .update(entityTag)
      .set({ deletedAt: null, updatedAt: now })
      .where(eq(entityTag.id, links[0]!.id));
  }
}
