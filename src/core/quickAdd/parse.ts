/**
 * Ajout rapide en une ligne : « Dentiste mardi 14h », « Appeler maman demain »,
 * « Resto le 3 janvier 20h30 ». Analyse 100 % locale, volontairement simple :
 * une date (facultative, aujourd'hui par défaut) et une heure (facultative).
 * Le reste de la ligne devient le titre.
 */
import { addDays, formatLocalDate, parseLocal, type LocalDate } from '../dates/local';
import { foldSameLength } from '../utils/text';

export interface QuickAdd {
  title: string;
  date: LocalDate;
  /** « HH:mm » ou null (journée entière). */
  time: string | null;
  /** Une date a été reconnue (sinon : aujourd'hui). */
  dateFound: boolean;
}

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Préfixes acceptés pour chaque mois (« janv », « fevrier », « dec »…). */
const MONTHS: [RegExp, number][] = [
  [/^janv?(ier)?$/, 1],
  [/^fevr?(ier)?$/, 2],
  [/^mars?$/, 3],
  [/^avr(il)?$/, 4],
  [/^mai$/, 5],
  [/^juin$/, 6],
  [/^juil(let)?$/, 7],
  [/^aout$/, 8],
  [/^sept?(embre)?$/, 9],
  [/^oct(obre)?$/, 10],
  [/^nov(embre)?$/, 11],
  [/^dec(embre)?$/, 12],
];
const MONTH_WORD =
  '(janv(?:ier)?|fevr?(?:ier)?|mars?|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept?(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)\\.?';

function monthNumber(word: string): number | null {
  return MONTHS.find(([re]) => re.test(word))?.[1] ?? null;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function validDate(year: number, month: number, day: number): LocalDate | null {
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return formatLocalDate(year, month, day);
}

/** Jour/mois sans année : cette année, ou l'an prochain si la date est passée. */
function upcoming(today: LocalDate, month: number, day: number): LocalDate | null {
  const t = parseLocal(today);
  const thisYear = validDate(t.year, month, day);
  if (thisYear && thisYear >= today) return thisYear;
  return validDate(t.year + 1, month, day) ?? thisYear;
}

interface Match {
  start: number;
  end: number;
}

type DateRule = {
  re: RegExp;
  date: (m: RegExpExecArray, today: LocalDate) => LocalDate | null;
};

const B = '(?<![\\p{L}\\d])'; // début de mot (lettres accentuées comprises)
const E = '(?![\\p{L}\\d])';

const DATE_RULES: DateRule[] = [
  // « le 24 décembre 2027 », « 3 janv »
  {
    re: new RegExp(`${B}(?:le\\s+)?(\\d{1,2})(?:er)?\\s+${MONTH_WORD}(?:\\s+(\\d{4}))?${E}`, 'u'),
    date: (m, today) => {
      const month = monthNumber(m[2]!);
      if (!month) return null;
      return m[3]
        ? validDate(Number(m[3]), month, Number(m[1]))
        : upcoming(today, month, Number(m[1]));
    },
  },
  // « 24/12 », « 24/12/2027 », « 24.12 »
  {
    re: new RegExp(`${B}(?:le\\s+)?(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{4}))?${E}`, 'u'),
    date: (m, today) =>
      m[3]
        ? validDate(Number(m[3]), Number(m[2]), Number(m[1]))
        : upcoming(today, Number(m[2]), Number(m[1])),
  },
  // « dans 3 jours », « dans 2 semaines »
  {
    re: new RegExp(`${B}dans\\s+(\\d{1,3})\\s+(jours?|semaines?)${E}`, 'u'),
    date: (m, today) => addDays(today, Number(m[1]) * (m[2]!.startsWith('semaine') ? 7 : 1)),
  },
  { re: new RegExp(`${B}apres[- ]demain${E}`, 'u'), date: (_m, today) => addDays(today, 2) },
  { re: new RegExp(`${B}demain${E}`, 'u'), date: (_m, today) => addDays(today, 1) },
  {
    re: new RegExp(`${B}(?:aujourd'hui|auj|ce soir|ce matin)${E}`, 'u'),
    date: (_m, today) => today,
  },
  // « mardi », « mardi prochain » : le prochain mardi (dans 7 jours si on est mardi)
  {
    re: new RegExp(`${B}(?:ce\\s+)?(${WEEKDAYS.join('|')})(?:\\s+prochain)?${E}`, 'u'),
    date: (m, today) => {
      const t = parseLocal(today);
      const current = new Date(Date.UTC(t.year, t.month - 1, t.day)).getUTCDay();
      const target = WEEKDAYS.indexOf(m[1]!);
      return addDays(today, (target - current + 7) % 7 || 7);
    },
  },
  // « le 24 » : ce mois-ci, ou le mois prochain si c'est passé
  {
    re: new RegExp(`${B}le\\s+(\\d{1,2})(?:er)?${E}(?!\\s*h)`, 'u'),
    date: (m, today) => {
      const t = parseLocal(today);
      const day = Number(m[1]);
      const here = validDate(t.year, t.month, day);
      if (here && here >= today) return here;
      const next = t.month === 12 ? { y: t.year + 1, m: 1 } : { y: t.year, m: t.month + 1 };
      return validDate(next.y, next.m, day);
    },
  },
];

// « 14h », « 14h30 », « 14:30 », « à 9h »
const TIME_RE = new RegExp(`${B}(?:a\\s+)?(\\d{1,2})(?:h(\\d{2})?|:(\\d{2}))${E}`, 'u');

function cut(text: string, matches: Match[]): string {
  let out = text;
  for (const m of [...matches].sort((a, b) => b.start - a.start)) {
    out = `${out.slice(0, m.start)} ${out.slice(m.end)}`;
  }
  return out
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
    .trim();
}

export function parseQuickAdd(input: string, today: LocalDate): QuickAdd | null {
  const text = input.trim();
  if (!text) return null;
  const folded = foldSameLength(text);
  const matches: Match[] = [];

  let date: LocalDate | null = null;
  for (const rule of DATE_RULES) {
    const m = rule.re.exec(folded);
    if (!m) continue;
    const value = rule.date(m, today);
    if (!value) continue;
    date = value;
    matches.push({ start: m.index, end: m.index + m[0].length });
    break;
  }

  let time: string | null = null;
  const t = TIME_RE.exec(folded);
  if (t && !matches.some((m) => t.index < m.end && t.index + t[0].length > m.start)) {
    const hour = Number(t[1]);
    const minute = Number(t[2] ?? t[3] ?? 0);
    if (hour <= 23 && minute <= 59) {
      time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      matches.push({ start: t.index, end: t.index + t[0].length });
    }
  }

  const rest = cut(text, matches);
  const title = rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : '';
  return { title, date: date ?? today, time, dateFound: date !== null };
}
