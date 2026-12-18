/** Accès aux données de l'agenda : tous les événements, tous modules confondus. */
import { and, eq, isNull } from 'drizzle-orm';

import { getRow, insertRow, updateRow } from '../data/entities';
import { softDelete } from '../data/trash';
import { deviceTimeZone, parseLocal, type LocalDate } from '../dates/local';
import type { Db } from '../db/client';
import { event, reminder, type Reminder, type ReminderSlot } from '../db/schema';
import { loadReminderInputs } from '../reminders/queries';
import type { QuickAdd } from '../quickAdd/parse';
import {
  advanceReminders,
  expandAgenda,
  mergeItems,
  type AgendaEvent,
  type AgendaItem,
} from './agenda';

export async function loadAgendaEvents(db: Db): Promise<AgendaEvent[]> {
  return db
    .select({
      id: event.id,
      title: event.title,
      startAt: event.startAt,
      allDay: event.allDay,
      timezone: event.timezone,
      rrule: event.rrule,
      sourceModule: event.sourceModule,
      entityType: event.entityType,
      entityId: event.entityId,
    })
    .from(event)
    .where(isNull(event.deletedAt));
}

/** Occurrences + rappels en avance entre `from` et `to` (jours de l'appareil). */
export async function loadAgenda(
  db: Db,
  from: LocalDate,
  to: LocalDate,
  deviceZone = deviceTimeZone(),
): Promise<AgendaItem[]> {
  const [events, reminders] = await Promise.all([loadAgendaEvents(db), loadReminderInputs(db)]);
  return mergeItems(
    expandAgenda(events, from, to, deviceZone),
    advanceReminders(events, reminders, from, to),
  );
}

/** Ajout rapide : un événement « core » + un rappel le matin même. */
export async function createQuickEvent(
  db: Db,
  input: QuickAdd,
  now = Date.now(),
  timezone = deviceTimeZone(),
) {
  const title = input.title.trim();
  if (!title) throw new Error('Il manque un titre.');
  const row = await insertRow(
    db,
    event,
    {
      title,
      startAt: input.time ? `${input.date}T${input.time}` : input.date,
      allDay: input.time === null,
      timezone,
      sourceModule: 'core',
    },
    now,
  );
  await insertRow(db, reminder, { eventId: row.id, offsetDays: 0, slot: 'morning' }, now);
  return row;
}

export interface EventDetail {
  event: typeof event.$inferSelect;
  reminders: Reminder[];
}

export async function getEvent(db: Db, id: string): Promise<EventDetail | null> {
  const row = await getRow(db, event, id);
  if (!row || row.deletedAt !== null) return null;
  const reminders = await db
    .select()
    .from(reminder)
    .where(and(eq(reminder.eventId, id), isNull(reminder.deletedAt)));
  return { event: row, reminders };
}

export interface EventChanges {
  title: string;
  date: LocalDate;
  time: string | null;
  /** Rappel du jour même : créneau, ou null pour aucun rappel. */
  reminderSlot: ReminderSlot | null;
}

/** Modifie un événement « core » (titre, date, heure, rappel du jour même). */
export async function updateEvent(db: Db, id: string, changes: EventChanges, now = Date.now()) {
  const title = changes.title.trim();
  if (!title) throw new Error('Il manque un titre.');
  parseLocal(changes.date);
  if (changes.time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(changes.time)) {
    throw new Error('Heure illisible (HH:MM).');
  }
  const updated = await updateRow(
    db,
    event,
    id,
    {
      title,
      startAt: changes.time ? `${changes.date}T${changes.time}` : changes.date,
      allDay: changes.time === null,
    },
    now,
  );
  if (!updated) throw new Error('Événement introuvable (dans la corbeille ?).');

  const sameDay = (
    await db
      .select()
      .from(reminder)
      .where(and(eq(reminder.eventId, id), eq(reminder.offsetDays, 0), isNull(reminder.deletedAt)))
  )[0];
  if (changes.reminderSlot === null) {
    if (sameDay) await updateRow(db, reminder, sameDay.id, { active: false }, now);
  } else if (sameDay) {
    await updateRow(db, reminder, sameDay.id, { active: true, slot: changes.reminderSlot }, now);
  } else {
    await insertRow(db, reminder, { eventId: id, offsetDays: 0, slot: changes.reminderSlot }, now);
  }
  return updated;
}

/** « Fait » / suppression : à la corbeille (restaurable 30 jours, avec ses rappels). */
export function deleteEvent(db: Db, id: string, now = Date.now()) {
  return softDelete(db, 'event', id, now);
}
