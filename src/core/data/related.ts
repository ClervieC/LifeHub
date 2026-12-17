/**
 * « Entités liées » : pour une entité donnée, ses événements (avec rappels),
 * documents, notes et étiquettes. Hors corbeille uniquement.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';

import type { Db } from '../db/client';
import {
  document,
  entityTag,
  event,
  note,
  reminder,
  tag,
  type Document,
  type EntityType,
  type Event,
  type Note,
  type Reminder,
  type Tag,
} from '../db/schema';

export interface RelatedEntities {
  events: (Event & { reminders: Reminder[] })[];
  documents: Document[];
  notes: Note[];
  tags: Tag[];
}

export async function relatedEntities(
  db: Db,
  entityType: EntityType,
  entityId: string,
): Promise<RelatedEntities> {
  const owned = <C extends typeof note>(t: C) =>
    and(eq(t.entityType, entityType), eq(t.entityId, entityId), isNull(t.deletedAt));

  const [events, documents, notes, links] = await Promise.all([
    db
      .select()
      .from(event)
      .where(owned(event as unknown as typeof note)),
    db
      .select()
      .from(document)
      .where(owned(document as unknown as typeof note)),
    db.select().from(note).where(owned(note)),
    db
      .select({ tag })
      .from(entityTag)
      .innerJoin(tag, eq(tag.id, entityTag.tagId))
      .where(
        and(
          eq(entityTag.entityType, entityType),
          eq(entityTag.entityId, entityId),
          isNull(entityTag.deletedAt),
          isNull(tag.deletedAt),
        ),
      ),
  ]);

  const reminders =
    events.length === 0
      ? []
      : await db
          .select()
          .from(reminder)
          .where(
            and(
              inArray(
                reminder.eventId,
                events.map((e) => e.id),
              ),
              isNull(reminder.deletedAt),
            ),
          );

  return {
    events: events
      .map((e) => ({ ...e, reminders: reminders.filter((r) => r.eventId === e.id) }))
      .sort((a, b) => a.startAt.localeCompare(b.startAt)),
    documents: documents.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')),
    notes: notes.sort((a, b) => b.createdAt - a.createdAt),
    tags: links.map((l) => l.tag).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  };
}
