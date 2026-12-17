import { and, eq, isNull } from 'drizzle-orm';

import type { Db } from '../db/client';
import { event, reminder } from '../db/schema';
import type { ReminderInput } from './schedule';

/** Rappels actifs dont ni le rappel ni l'événement ne sont dans la corbeille. */
export async function loadReminderInputs(db: Db): Promise<ReminderInput[]> {
  const rows = await db
    .select({
      reminderId: reminder.id,
      eventId: event.id,
      title: event.title,
      startAt: event.startAt,
      rrule: event.rrule,
      offsetDays: reminder.offsetDays,
      slot: reminder.slot,
    })
    .from(reminder)
    .innerJoin(event, eq(event.id, reminder.eventId))
    .where(and(eq(reminder.active, true), isNull(reminder.deletedAt), isNull(event.deletedAt)));
  return rows;
}
