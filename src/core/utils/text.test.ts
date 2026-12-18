import { describe, expect, it } from 'vitest';

import { maskDateInput } from './text';

/** Tape les touches une à une (« ⌫ » = effacer), comme sur le pavé numérique. */
function type(keys: string, start = ''): string {
  let value = start;
  for (const key of keys) {
    const next = key === '⌫' ? value.slice(0, -1) : value + key;
    value = maskDateInput(next, value);
  }
  return value;
}

describe('maskDateInput', () => {
  it('ajoute les « / » au fil de la frappe', () => {
    expect(type('1')).toBe('1');
    expect(type('12')).toBe('12/');
    expect(type('1205')).toBe('12/05/');
    expect(type('12051990')).toBe('12/05/1990');
    expect(type('120519901')).toBe('12/05/1990');
    expect(type('120590')).toBe('12/05/90');
  });

  it('effacer passe le « / » avec le chiffre', () => {
    expect(type('12⌫')).toBe('12');
    expect(type('12⌫⌫')).toBe('1');
    expect(type('1205⌫')).toBe('12/05');
    expect(type('1205⌫⌫')).toBe('12/0');
  });

  it('clavier complet : « / » tapé à la main, jour sur un chiffre', () => {
    expect(type('12/05')).toBe('12/05/');
    expect(type('1/5/1990')).toBe('01/05/1990');
    expect(type('1.2.')).toBe('01/02/');
  });

  it('collé', () => {
    expect(maskDateInput('12/05/1990')).toBe('12/05/1990');
    expect(maskDateInput('1990-05-12')).toBe('1990-05-12');
  });
});
