import { describe, expect, it } from 'vitest';

import { safeEqual } from './_lib';
import { parseDigests } from './push-schedule';

describe('parseDigests', () => {
  const ok = { day: '2026-12-17', slot: 'morning', payload: 'abc' };

  it('accepte une liste valide', () => {
    expect(parseDigests([ok, { ...ok, slot: 'afternoon' }])).toHaveLength(2);
  });

  it.each([
    ['jour mal formé', { ...ok, day: '17/12/2026' }],
    ['créneau inconnu', { ...ok, slot: 'night' }],
    ['charge vide', { ...ok, payload: '' }],
    ['charge trop grosse', { ...ok, payload: 'a'.repeat(3001) }],
  ])('refuse : %s', (_, digest) => {
    expect(() => parseDigests([digest])).toThrow();
  });

  it('refuse un créneau en double (au plus une notification par jour et par créneau)', () => {
    expect(() => parseDigests([ok, ok])).toThrow(/double/);
  });

  it('refuse autre chose qu’une liste, ou une liste trop longue', () => {
    expect(() => parseDigests('x')).toThrow();
    expect(() => parseDigests(Array.from({ length: 65 }, () => ok))).toThrow();
  });
});

describe('safeEqual', () => {
  it('compare sans dépendre de la longueur', () => {
    expect(safeEqual('secret', 'secret')).toBe(true);
    expect(safeEqual('secret', 'secre')).toBe(false);
    expect(safeEqual('', 'x')).toBe(false);
  });
});
