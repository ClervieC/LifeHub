import { describe, expect, it } from 'vitest';

import {
  addDays,
  diffDays,
  instantToWall,
  parseLocal,
  timeZoneOffset,
  todayIn,
  zonedToInstant,
} from './local';

describe('dates locales', () => {
  it('ajoute des jours en traversant mois et années', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('compte les jours sans être perturbé par le changement d’heure', () => {
    // 29 mars 2026 : passage à l'heure d'été en Europe.
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    expect(diffDays('2026-10-26', '2026-10-24')).toBe(-2);
  });

  it('refuse une date mal formée', () => {
    expect(() => parseLocal('2026-3-1')).toThrow();
  });
});

describe('fuseaux horaires', () => {
  it('donne le décalage été / hiver', () => {
    expect(timeZoneOffset(new Date('2026-01-15T12:00:00Z'), 'Europe/Bucharest')).toBe(2 * 3600_000);
    expect(timeZoneOffset(new Date('2026-07-15T12:00:00Z'), 'Europe/Bucharest')).toBe(3 * 3600_000);
  });

  it('convertit une heure murale en instant, de part et d’autre du changement d’heure', () => {
    const wall = { year: 2026, month: 3, day: 28, hour: 10, minute: 0, hasTime: true };
    expect(zonedToInstant(wall, 'Europe/Paris').toISOString()).toBe('2026-03-28T09:00:00.000Z');
    expect(zonedToInstant({ ...wall, day: 30 }, 'Europe/Paris').toISOString()).toBe(
      '2026-03-30T08:00:00.000Z',
    );
  });

  it('décale vers l’avant une heure qui n’existe pas (02:30 le jour du passage à l’été)', () => {
    const instant = zonedToInstant(
      { year: 2026, month: 3, day: 29, hour: 2, minute: 30, hasTime: true },
      'Europe/Paris',
    );
    const wall = instantToWall(instant, 'Europe/Paris');
    expect([wall.hour, wall.minute]).toEqual([3, 30]);
  });

  it('résout une heure ambiguë (passage à l’hiver) sur une heure existante', () => {
    const instant = zonedToInstant(
      { year: 2026, month: 10, day: 25, hour: 2, minute: 30, hasTime: true },
      'Europe/Paris',
    );
    const wall = instantToWall(instant, 'Europe/Paris');
    expect([wall.day, wall.hour, wall.minute]).toEqual([25, 2, 30]);
  });

  it('donne la date du jour dans le fuseau demandé', () => {
    const now = new Date('2026-12-31T23:30:00Z');
    expect(todayIn('UTC', now)).toBe('2026-12-31');
    expect(todayIn('Europe/Bucharest', now)).toBe('2027-01-01');
    expect(todayIn('America/New_York', now)).toBe('2026-12-31');
  });
});
