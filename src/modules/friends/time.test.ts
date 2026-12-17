import { describe, expect, it } from 'vitest';

import { localClock } from './time';

describe('heure locale', () => {
  // 17 décembre 2026, 22:30 à Bucarest (UTC+2)
  const now = new Date('2026-12-17T20:30:00Z');

  it('heure et décalage', () => {
    expect(localClock('Europe/Paris', 'Europe/Bucharest', now)).toEqual({
      time: '21:30',
      difference: '−1 h',
      dayShift: null,
    });
  });

  it('demi-heures et changement de jour', () => {
    expect(localClock('Asia/Kolkata', 'Europe/Bucharest', now)).toEqual({
      time: '02:00',
      difference: '+3 h 30',
      dayShift: 'demain',
    });
    expect(localClock('America/Los_Angeles', 'Asia/Tokyo', now).dayShift).toBe('hier');
  });

  it('même fuseau', () => {
    expect(localClock('Europe/Bucharest', 'Europe/Bucharest', now).difference).toBeNull();
  });
});
