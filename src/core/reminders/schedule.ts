/**
 * Calcul des rappels : pour chaque occurrence d'un événement, un rappel tombe
 * `offsetDays` jours avant, dans un créneau (matin ou fin d'après-midi).
 * Logique pure, sans base ni réseau.
 */
import { addDays, diffDays, toLocalDate, type LocalDate } from '../dates/local';
import { occurrencesBetween } from '../dates/recurrence';
import type { ReminderSlot } from '../db/schema';

export const SLOT_ORDER: Record<ReminderSlot, number> = { morning: 0, afternoon: 1 };

export interface ReminderInput {
  reminderId: string;
  eventId: string;
  title: string;
  startAt: string;
  rrule: string | null;
  offsetDays: number;
  slot: ReminderSlot;
}

export interface DueReminder {
  reminderId: string;
  eventId: string;
  title: string;
  /** Jour où le rappel doit être envoyé. */
  day: LocalDate;
  slot: ReminderSlot;
  /** Occurrence concernée (même format que startAt). */
  occurrence: string;
  /** Jours entre le rappel et l'occurrence. */
  daysBefore: number;
}

/** Rappels à envoyer entre `from` et `to` (inclus), triés par jour, créneau, titre. */
export function remindersBetween(
  items: readonly ReminderInput[],
  from: LocalDate,
  to: LocalDate,
): DueReminder[] {
  const due: DueReminder[] = [];
  for (const item of items) {
    const offset = Math.max(0, item.offsetDays);
    // Un rappel envoyé entre from et to vise une occurrence entre from+offset et to+offset.
    const occurrences = occurrencesBetween(
      { startAt: item.startAt, rrule: item.rrule },
      addDays(from, offset),
      addDays(to, offset),
    );
    for (const occurrence of occurrences) {
      const day = addDays(toLocalDate(occurrence), -offset);
      due.push({
        reminderId: item.reminderId,
        eventId: item.eventId,
        title: item.title,
        day,
        slot: item.slot,
        occurrence,
        daysBefore: diffDays(day, toLocalDate(occurrence)),
      });
    }
  }
  return due.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot] ||
      a.title.localeCompare(b.title, 'fr'),
  );
}

export interface SlotDigest {
  day: LocalDate;
  slot: ReminderSlot;
  title: string;
  body: string;
  /** Page à ouvrir au tap sur la notification. */
  url: string;
  count: number;
}

const MAX_LINES = 6;

export function whenLabel(daysBefore: number): string {
  if (daysBefore === 0) return 'aujourd’hui';
  if (daysBefore === 1) return 'demain';
  return `dans ${daysBefore} jours`;
}

/** Regroupe les rappels par (jour, créneau) : une seule notification par créneau. */
export function buildDigests(due: readonly DueReminder[]): SlotDigest[] {
  const groups = new Map<string, DueReminder[]>();
  for (const item of due) {
    const key = `${item.day}|${item.slot}`;
    const list = groups.get(key) ?? [];
    // Un même événement ne figure qu'une fois par créneau.
    if (!list.some((r) => r.eventId === item.eventId && r.occurrence === item.occurrence)) {
      list.push(item);
    }
    groups.set(key, list);
  }

  return [...groups.values()].map((items) => {
    const first = items[0]!;
    const lines = items.slice(0, MAX_LINES).map((r) => `• ${r.title} (${whenLabel(r.daysBefore)})`);
    if (items.length > MAX_LINES) lines.push(`… et ${items.length - MAX_LINES} autre(s)`);
    return {
      day: first.day,
      slot: first.slot,
      title:
        items.length === 1
          ? `Rappel : ${first.title}`
          : `${items.length} rappels ${first.slot === 'morning' ? 'ce matin' : 'ce soir'}`,
      body:
        items.length === 1 ? `${first.title}, ${whenLabel(first.daysBefore)}.` : lines.join('\n'),
      url: '/',
      count: items.length,
    };
  });
}
