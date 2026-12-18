/** Formats de dates de l'agenda (français). */
import { formatLocalDate, parseLocal, type LocalDate } from '../dates/local';

const utc = (day: LocalDate) => {
  const w = parseLocal(day);
  return new Date(Date.UTC(w.year, w.month - 1, w.day));
};

function fmt(day: LocalDate, options: Intl.DateTimeFormatOptions): string {
  return utc(day).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' });
}

/** « mardi 22 décembre » */
export function longDay(day: LocalDate): string {
  return fmt(day, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** « mar. 22 déc. » */
export function shortDay(day: LocalDate): string {
  return fmt(day, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** « décembre 2026 » */
export function monthTitle(day: LocalDate): string {
  const s = fmt(day, { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Valeur du champ date « 22/12/2026 ». */
export function dayInput(day: LocalDate): string {
  const w = parseLocal(day);
  return `${String(w.day).padStart(2, '0')}/${String(w.month).padStart(2, '0')}/${w.year}`;
}

/** « 22/12/2026 » (ou « 22/12/26 ») → « 2026-12-22 », null si illisible ou impossible. */
export function parseDayInput(text: string): LocalDate | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\s*$/.exec(text);
  if (!m) return null;
  const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const month = Number(m[2]);
  const day = Number(m[1]);
  if (month < 1 || month > 12) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > last) return null;
  return formatLocalDate(year, month, day);
}

/** « 9:5 », « 09h05 », « 9 » → « 09:05 » / « 09:00 » ; vide → null ; 'invalid' sinon. */
export function parseTimeInput(text: string): string | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})(?:\s*[:h]\s*(\d{1,2})?)?$/i.exec(t);
  if (!m) return 'invalid';
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return 'invalid';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}
