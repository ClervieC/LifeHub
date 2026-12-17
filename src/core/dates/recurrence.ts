/**
 * Occurrences des événements récurrents (anniversaires, loyers, vaccins…).
 *
 * Les règles RRULE (RFC 5545) sont évaluées en heure « flottante » : l'heure
 * murale de l'événement est portée par les composantes UTC, donc une récurrence
 * garde la même heure locale quel que soit le changement d'heure.
 *
 * Deux écarts volontaires avec la RFC (qui saute les dates impossibles) :
 * - annuel à partir d'un 29 février → le 28 février les années non bissextiles ;
 * - mensuel à partir d'un 29, 30 ou 31 → le dernier jour du mois quand il est plus court
 *   (un loyer du 31 tombe le 30 avril, le 28 février…).
 */
import { RRule, type Options } from 'rrule';

import {
  floatingToWall,
  formatWall,
  parseLocal,
  wallToFloating,
  type LocalDate,
  type LocalDateTime,
} from './local';

export interface RecurringSource {
  /** « YYYY-MM-DD » si toute la journée, sinon « YYYY-MM-DDTHH:mm ». */
  startAt: string;
  rrule: string | null;
}

const MAX_OCCURRENCES = 1000;

const isEmpty = (value: unknown) =>
  value === undefined || value === null || (Array.isArray(value) && value.length === 0);

/** Applique les écarts « 29 février » et « fin de mois » quand la règle ne précise rien. */
export function normalizeRule(rule: Partial<Options>, start: Date): Partial<Options> {
  const day = start.getUTCDate();
  const month = start.getUTCMonth() + 1;
  const unconstrained =
    isEmpty(rule.bymonthday) &&
    isEmpty(rule.byweekday) &&
    isEmpty(rule.byyearday) &&
    isEmpty(rule.byweekno) &&
    isEmpty(rule.bysetpos);

  if (
    rule.freq === RRule.YEARLY &&
    unconstrained &&
    isEmpty(rule.bymonth) &&
    month === 2 &&
    day === 29
  ) {
    // Dernier jour de février : 29 les années bissextiles, 28 sinon.
    return { ...rule, bymonth: [2], bymonthday: [-1] };
  }
  if (rule.freq === RRule.MONTHLY && unconstrained && day >= 29) {
    // Le plus grand jour existant parmi 28..jour de départ.
    const days = [];
    for (let d = 28; d <= day; d++) days.push(d);
    return { ...rule, bymonthday: days, bysetpos: [-1] };
  }
  return rule;
}

function buildRule(source: RecurringSource): RRule {
  const start = wallToFloating(parseLocal(source.startAt));
  const parsed = RRule.parseString(source.rrule ?? '');
  return new RRule({ ...normalizeRule(parsed, start), dtstart: start, tzid: null });
}

/**
 * Occurrences dont la date est comprise entre `from` et `to` (inclus),
 * au même format que `startAt`.
 */
export function occurrencesBetween(
  source: RecurringSource,
  from: LocalDate,
  to: LocalDate,
): (LocalDate | LocalDateTime)[] {
  const hasTime = parseLocal(source.startAt).hasTime;
  const lower = wallToFloating({ ...parseLocal(from), hour: 0, minute: 0, hasTime: true });
  const upper = wallToFloating({ ...parseLocal(to), hour: 23, minute: 59, hasTime: true });

  if (!source.rrule) {
    const start = wallToFloating(parseLocal(source.startAt));
    return start >= lower && start <= upper ? [source.startAt] : [];
  }

  const dates: Date[] = [];
  buildRule(source).between(lower, upper, true, (_date, i) => {
    dates.push(_date);
    return i < MAX_OCCURRENCES - 1;
  });
  return dates.map((d) => formatWall(floatingToWall(d, hasTime)));
}

/** Prochaine occurrence à partir de `from` (inclus), ou null s'il n'y en a plus. */
export function nextOccurrence(
  source: RecurringSource,
  from: LocalDate,
): LocalDate | LocalDateTime | null {
  const hasTime = parseLocal(source.startAt).hasTime;
  const lower = wallToFloating({ ...parseLocal(from), hour: 0, minute: 0, hasTime: true });
  if (!source.rrule) {
    return wallToFloating(parseLocal(source.startAt)) >= lower ? source.startAt : null;
  }
  const next = buildRule(source).after(lower, true);
  return next ? formatWall(floatingToWall(next, hasTime)) : null;
}

/** Valide une règle saisie à la main. Renvoie un message d'erreur, ou null si elle est valide. */
export function validateRule(rrule: string): string | null {
  try {
    const parsed = RRule.parseString(rrule);
    if (parsed.freq === undefined) return 'FREQ manquant.';
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Règle invalide.';
  }
}
