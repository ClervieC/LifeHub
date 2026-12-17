import { describe, expect, it } from 'vitest';

import { zonedToInstant, parseLocal } from './local';
import { nextOccurrence, occurrencesBetween, validateRule } from './recurrence';

describe('récurrences', () => {
  it('anniversaire annuel', () => {
    const birthday = { startAt: '1994-06-12', rrule: 'FREQ=YEARLY' };
    expect(occurrencesBetween(birthday, '2026-01-01', '2028-12-31')).toEqual([
      '2026-06-12',
      '2027-06-12',
      '2028-06-12',
    ]);
  });

  it('29 février : le 28 février les années non bissextiles', () => {
    const leap = { startAt: '2000-02-29', rrule: 'FREQ=YEARLY' };
    expect(occurrencesBetween(leap, '2026-01-01', '2029-12-31')).toEqual([
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
      '2029-02-28',
    ]);
  });

  it('loyer le 31 : dernier jour du mois quand il est plus court', () => {
    const rent = { startAt: '2026-01-31', rrule: 'FREQ=MONTHLY' };
    expect(occurrencesBetween(rent, '2026-01-01', '2026-05-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('mensuel le 30 : 29 février en année bissextile, 30 ailleurs', () => {
    const rule = { startAt: '2028-01-30', rrule: 'FREQ=MONTHLY' };
    expect(occurrencesBetween(rule, '2028-01-01', '2028-03-31')).toEqual([
      '2028-01-30',
      '2028-02-29',
      '2028-03-30',
    ]);
  });

  it('dernier jour du mois explicite (BYMONTHDAY=-1)', () => {
    const rule = { startAt: '2026-01-31', rrule: 'FREQ=MONTHLY;BYMONTHDAY=-1' };
    expect(occurrencesBetween(rule, '2026-02-01', '2026-04-30')).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('garde l’heure locale au changement d’heure (hebdo 10:00 à Paris)', () => {
    const weekly = { startAt: '2026-03-22T10:00', rrule: 'FREQ=WEEKLY' };
    const occurrences = occurrencesBetween(weekly, '2026-03-20', '2026-04-05');
    expect(occurrences).toEqual(['2026-03-22T10:00', '2026-03-29T10:00', '2026-04-05T10:00']);
    // L'instant réel change de décalage, l'heure murale non.
    const instants = occurrences.map((o) =>
      zonedToInstant(parseLocal(o), 'Europe/Paris').toISOString(),
    );
    expect(instants).toEqual([
      '2026-03-22T09:00:00.000Z',
      '2026-03-29T08:00:00.000Z',
      '2026-04-05T08:00:00.000Z',
    ]);
  });

  it('respecte COUNT et UNTIL (vaccin en 3 doses)', () => {
    const doses = { startAt: '2026-01-10', rrule: 'FREQ=MONTHLY;INTERVAL=2;COUNT=3' };
    expect(occurrencesBetween(doses, '2026-01-01', '2027-12-31')).toEqual([
      '2026-01-10',
      '2026-03-10',
      '2026-05-10',
    ]);
  });

  it('événement ponctuel : présent seulement dans sa fenêtre', () => {
    const once = { startAt: '2026-05-04T09:30', rrule: null };
    expect(occurrencesBetween(once, '2026-05-01', '2026-05-31')).toEqual(['2026-05-04T09:30']);
    expect(occurrencesBetween(once, '2026-06-01', '2026-06-30')).toEqual([]);
  });

  it('prochaine occurrence', () => {
    const birthday = { startAt: '1994-06-12', rrule: 'FREQ=YEARLY' };
    expect(nextOccurrence(birthday, '2026-06-12')).toBe('2026-06-12');
    expect(nextOccurrence(birthday, '2026-06-13')).toBe('2027-06-12');
    expect(nextOccurrence({ startAt: '2020-01-01', rrule: null }, '2026-01-01')).toBeNull();
  });

  it('valide une règle', () => {
    expect(validateRule('FREQ=WEEKLY;BYDAY=MO')).toBeNull();
    expect(validateRule('BYDAY=MO')).not.toBeNull();
  });
});
