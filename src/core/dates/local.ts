/**
 * Dates « murales » (heure locale sans fuseau) et conversions avec les fuseaux IANA.
 *
 * - LocalDate : « YYYY-MM-DD »
 * - LocalDateTime : « YYYY-MM-DDTHH:mm »
 *
 * Les calculs de calendrier (ajouter des jours, récurrences) se font sur ces valeurs
 * en arithmétique UTC, ce qui évite tout effet de changement d'heure. On ne passe
 * à un instant réel (Date) qu'au dernier moment, avec zonedToInstant().
 */

export type LocalDate = string;
export type LocalDateTime = string;

export interface WallTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  hasTime: boolean;
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

export function parseLocal(value: string): WallTime {
  const m = LOCAL_RE.exec(value);
  if (!m) throw new Error(`Date locale invalide : « ${value} »`);
  const [, y, mo, d, h, mi] = m;
  return {
    year: Number(y),
    month: Number(mo),
    day: Number(d),
    hour: h === undefined ? 0 : Number(h),
    minute: mi === undefined ? 0 : Number(mi),
    hasTime: h !== undefined,
  };
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export function formatLocalDate(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function formatWall(w: WallTime): string {
  const date = formatLocalDate(w.year, w.month, w.day);
  return w.hasTime ? `${date}T${pad(w.hour)}:${pad(w.minute)}` : date;
}

/** Date « flottante » : les composantes UTC portent l'heure murale. */
export function wallToFloating(w: WallTime): Date {
  return new Date(Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute));
}

export function floatingToWall(date: Date, hasTime: boolean): WallTime {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: hasTime ? date.getUTCHours() : 0,
    minute: hasTime ? date.getUTCMinutes() : 0,
    hasTime,
  };
}

/** Partie date d'une valeur locale. */
export function toLocalDate(value: string): LocalDate {
  return value.slice(0, 10);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const w = parseLocal(date);
  const d = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  return formatLocalDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Nombre de jours de `from` à `to` (négatif si `to` est avant). */
export function diffDays(from: LocalDate, to: LocalDate): number {
  const a = parseLocal(from);
  const b = parseLocal(to);
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  );
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Heure murale d'un instant dans un fuseau. */
export function instantToWall(instant: Date, timeZone: string): WallTime {
  const parts: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(instant)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year!,
    month: parts.month!,
    day: parts.day!,
    hour: parts.hour!,
    minute: parts.minute!,
    hasTime: true,
  };
}

/** Décalage du fuseau à cet instant, en ms (ex. +7 200 000 pour UTC+2). */
export function timeZoneOffset(instant: Date, timeZone: string): number {
  const w = instantToWall(instant, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const truncated = Math.floor(instant.getTime() / 60_000) * 60_000;
  return asUtc - truncated;
}

/**
 * Instant réel correspondant à une heure murale dans un fuseau.
 * - Heure inexistante (passage à l'heure d'été, ex. 02:30) : décalée vers l'avant (03:30).
 * - Heure ambiguë (passage à l'heure d'hiver) : une des deux occurrences, de façon stable.
 */
export function zonedToInstant(w: WallTime, timeZone: string): Date {
  const guess = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const o1 = timeZoneOffset(new Date(guess), timeZone);
  const t1 = guess - o1;
  const o2 = timeZoneOffset(new Date(t1), timeZone);
  if (o1 === o2) return new Date(t1);
  const t2 = guess - o2;
  if (timeZoneOffset(new Date(t2), timeZone) === o2) return new Date(t2);
  // Dans le « trou » du changement d'heure : on avance du décalage manquant.
  return new Date(guess - Math.min(o1, o2));
}

/** Date du jour dans un fuseau. */
export function todayIn(timeZone: string, now: Date = new Date()): LocalDate {
  const w = instantToWall(now, timeZone);
  return formatLocalDate(w.year, w.month, w.day);
}

/** Fuseau de l'appareil (ex. « Europe/Bucharest »). */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
