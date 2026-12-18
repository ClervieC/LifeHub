import { describe, expect, it } from 'vitest';

import { dayInput, longDay, monthTitle, parseDayInput, parseTimeInput, shortDay } from './format';

describe('formats de l’agenda', () => {
  it('libellés', () => {
    expect(longDay('2026-12-22')).toBe('mardi 22 décembre');
    expect(shortDay('2026-12-22')).toBe('mar. 22 déc.');
    expect(monthTitle('2026-12-01')).toBe('Décembre 2026');
  });

  it('champ date', () => {
    expect(dayInput('2026-01-05')).toBe('05/01/2026');
    expect(parseDayInput('5/1/2026')).toBe('2026-01-05');
    expect(parseDayInput('29/02/28')).toBe('2028-02-29');
    expect(parseDayInput('29/02/2027')).toBeNull();
    expect(parseDayInput('demain')).toBeNull();
  });

  it('champ heure', () => {
    expect(parseTimeInput('')).toBeNull();
    expect(parseTimeInput('9')).toBe('09:00');
    expect(parseTimeInput('9h5')).toBe('09:05');
    expect(parseTimeInput('14:30')).toBe('14:30');
    expect(parseTimeInput('24:00')).toBe('invalid');
    expect(parseTimeInput('midi')).toBe('invalid');
  });
});
