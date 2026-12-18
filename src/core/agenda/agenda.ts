/**
 * Agenda unifié : les occurrences de tous les événements (tous modules) sur une période,
 * plus les rappels « en avance » (J-7 d'un anniversaire…). Logique pure, testée.
 */
import {
  addDays,
  diffDays,
  instantToWall,
  parseLocal,
  zonedToInstant,
  type LocalDate,
} from '../dates/local';
import { occurrencesBetween } from '../dates/recurrence';
import { remindersBetween, type ReminderInput } from '../reminders/schedule';

export interface AgendaEvent {
  id: string;
  title: string;
  startAt: string;
  allDay: boolean;
  timezone: string;
  rrule: string | null;
  sourceModule: string;
  entityType: string | null;
  entityId: string | null;
}

export interface AgendaItem {
  /** Unique par occurrence (et par rappel). */
  key: string;
  event: AgendaEvent;
  /** Jour affiché, dans le fuseau de l'appareil. */
  date: LocalDate;
  /** « HH:mm » dans le fuseau de l'appareil, null si journée entière. */
  time: string | null;
  /**
   * Rappel en avance : l'occurrence est dans `daysBefore` jours (« dans 7 jours »).
   * Absent pour l'occurrence elle-même.
   */
  advance?: { daysBefore: number; occurrence: LocalDate };
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Jour et heure d'une occurrence vus depuis l'appareil. Un événement à 18h à Montréal
 * s'affiche à 01h le lendemain à Bucarest ; une journée entière ne bouge pas.
 */
export function toDeviceTime(
  occurrence: string,
  event: Pick<AgendaEvent, 'allDay' | 'timezone'>,
  deviceZone: string,
): { date: LocalDate; time: string | null } {
  const wall = parseLocal(occurrence);
  if (event.allDay || !wall.hasTime) return { date: occurrence.slice(0, 10), time: null };
  const local =
    event.timezone === deviceZone
      ? wall
      : instantToWall(zonedToInstant(wall, event.timezone), deviceZone);
  return {
    date: `${local.year}-${pad(local.month)}-${pad(local.day)}`,
    time: `${pad(local.hour)}:${pad(local.minute)}`,
  };
}

function compareItems(a: AgendaItem, b: AgendaItem): number {
  return (
    a.date.localeCompare(b.date) ||
    // Journées entières d'abord, puis par heure ; les rappels en avance après le reste.
    Number(a.time !== null) - Number(b.time !== null) ||
    (a.time ?? '').localeCompare(b.time ?? '') ||
    Number(!!a.advance) - Number(!!b.advance) ||
    a.event.title.localeCompare(b.event.title, 'fr')
  );
}

/** Occurrences entre `from` et `to` inclus (jours de l'appareil), triées. */
export function expandAgenda(
  events: readonly AgendaEvent[],
  from: LocalDate,
  to: LocalDate,
  deviceZone: string,
): AgendaItem[] {
  const items: AgendaItem[] = [];
  for (const event of events) {
    // Marge d'un jour : un décalage de fuseau peut faire changer de jour.
    for (const occurrence of occurrencesBetween(event, addDays(from, -1), addDays(to, 1))) {
      const { date, time } = toDeviceTime(occurrence, event, deviceZone);
      if (date < from || date > to) continue;
      items.push({ key: `${event.id}|${occurrence}`, event, date, time });
    }
  }
  return items.sort(compareItems);
}

/**
 * Rappels en avance tombant entre `from` et `to` (le J-7 d'un anniversaire),
 * hors rappels du jour même (déjà visibles via l'occurrence).
 */
export function advanceReminders(
  events: readonly AgendaEvent[],
  reminders: readonly ReminderInput[],
  from: LocalDate,
  to: LocalDate,
): AgendaItem[] {
  const byId = new Map(events.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const items: AgendaItem[] = [];
  for (const due of remindersBetween(reminders, from, to)) {
    const event = byId.get(due.eventId);
    if (!event || due.daysBefore <= 0) continue;
    const key = `${event.id}|${due.occurrence}|-${due.daysBefore}`;
    if (seen.has(key)) continue; // matin + après-midi : une seule ligne
    seen.add(key);
    items.push({
      key,
      event,
      date: due.day,
      time: null,
      advance: { daysBefore: due.daysBefore, occurrence: due.occurrence.slice(0, 10) },
    });
  }
  return items.sort(compareItems);
}

export function mergeItems(...lists: AgendaItem[][]): AgendaItem[] {
  return lists.flat().sort(compareItems);
}

// ---------------------------------------------------------------------------
// Sections de l'écran Aujourd'hui

/** Lundi de la semaine de `day`. */
export function startOfWeek(day: LocalDate): LocalDate {
  const w = parseLocal(day);
  const weekday = new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay(); // 0 = dimanche
  return addDays(day, -((weekday + 6) % 7));
}

export function endOfMonth(day: LocalDate): LocalDate {
  const w = parseLocal(day);
  const last = new Date(Date.UTC(w.year, w.month, 0)).getUTCDate();
  return `${w.year}-${pad(w.month)}-${pad(last)}`;
}

/** Horizon minimal de l'écran Aujourd'hui : un mois glissant. */
export const AGENDA_MIN_DAYS = 30;

export interface AgendaSection {
  id: 'today' | 'week' | 'month' | 'later';
  title: string;
  from: LocalDate;
  to: LocalDate;
}

/**
 * Aujourd'hui / Cette semaine (jusqu'à dimanche) / Ce mois-ci (jusqu'à la fin du mois),
 * sans recouvrement. En fin de mois, « Le mois prochain » complète jusqu'à 30 jours.
 */
export function agendaSections(today: LocalDate): AgendaSection[] {
  const sunday = addDays(startOfWeek(today), 6);
  const monthEnd = endOfMonth(today);
  const horizon = addDays(today, AGENDA_MIN_DAYS);
  const sections: AgendaSection[] = [{ id: 'today', title: 'Aujourd’hui', from: today, to: today }];
  if (sunday > today) {
    sections.push({ id: 'week', title: 'Cette semaine', from: addDays(today, 1), to: sunday });
  }
  if (monthEnd > sunday) {
    sections.push({ id: 'month', title: 'Ce mois-ci', from: addDays(sunday, 1), to: monthEnd });
  }
  const lastEnd = sections.at(-1)!.to;
  if (horizon > lastEnd) {
    sections.push({
      id: 'later',
      title: 'Le mois prochain',
      from: addDays(lastEnd, 1),
      to: horizon,
    });
  }
  return sections;
}

export function itemsIn(items: readonly AgendaItem[], section: AgendaSection): AgendaItem[] {
  return items.filter((i) => i.date >= section.from && i.date <= section.to);
}

/** « dans 7 jours », « demain ». */
export function inDaysLabel(days: number): string {
  if (days === 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  return `dans ${days} jours`;
}

/** Jours entre aujourd'hui et une date (pour les libellés relatifs). */
export function daysFrom(today: LocalDate, day: LocalDate): number {
  return diffDays(today, day);
}

// ---------------------------------------------------------------------------
// Calendrier mensuel

/** Les jours affichés pour le mois de `day` : semaines complètes, du lundi au dimanche. */
export function monthGrid(day: LocalDate): LocalDate[][] {
  const w = parseLocal(day);
  const first = `${w.year}-${pad(w.month)}-01`;
  const last = endOfMonth(day);
  const weeks: LocalDate[][] = [];
  let cursor = startOfWeek(first);
  while (cursor <= last) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(cursor, i)));
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

/** Premier jour du mois décalé de `delta` mois. */
export function shiftMonth(day: LocalDate, delta: number): LocalDate {
  const w = parseLocal(day);
  const index = w.year * 12 + (w.month - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}-01`;
}

/** Description courte d'une règle de récurrence. */
export function recurrenceLabel(rrule: string | null): string | null {
  if (!rrule) return null;
  const freq = /FREQ=(\w+)/.exec(rrule)?.[1];
  const interval = Number(/INTERVAL=(\d+)/.exec(rrule)?.[1] ?? 1);
  const every = (one: string, many: string, feminine = false) =>
    interval > 1 ? `${feminine ? 'Toutes' : 'Tous'} les ${interval} ${many}` : one;
  switch (freq) {
    case 'DAILY':
      return every('Tous les jours', 'jours');
    case 'WEEKLY':
      return every('Toutes les semaines', 'semaines', true);
    case 'MONTHLY':
      return every('Tous les mois', 'mois');
    case 'YEARLY':
      return every('Tous les ans', 'ans');
    default:
      return 'Répété';
  }
}
