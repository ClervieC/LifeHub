import { describe, expect, it } from 'vitest';

import { activateSpace, scopedKey, spaceFor } from './space';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe('espaces de compte', () => {
  it('le premier compte reprend les données d’avant les comptes', () => {
    const storage = memoryStorage();
    expect(spaceFor('aaa-111', storage)).toEqual({
      userId: 'aaa-111',
      dbName: 'lifehub.db',
      cipherKeyId: 'data-key',
      storagePrefix: 'lifehub',
    });
  });

  it('les comptes suivants ont leur propre base, clé et réglages', () => {
    const storage = memoryStorage();
    spaceFor('aaa-111', storage);
    expect(spaceFor('bbb-222', storage)).toEqual({
      userId: 'bbb-222',
      dbName: 'lifehub-bbb-222.db',
      cipherKeyId: 'data-key-bbb-222',
      storagePrefix: 'lifehub.bbb-222',
    });
  });

  it('un compte retrouve toujours le même espace', () => {
    const storage = memoryStorage();
    const first = spaceFor('aaa-111', storage);
    spaceFor('bbb-222', storage);
    expect(spaceFor('aaa-111', storage)).toEqual(first);
    expect(spaceFor('bbb-222', storage).dbName).toBe('lifehub-bbb-222.db');
  });

  it('identifiant nettoyé pour les noms de fichiers', () => {
    const storage = memoryStorage();
    spaceFor('x', storage);
    expect(spaceFor('../etc/passwd', storage).dbName).toBe('lifehub-etcpasswd.db');
  });

  it('clés de réglages préfixées par compte', () => {
    activateSpace(spaceFor('aaa-111', memoryStorage()));
    expect(scopedKey('lock')).toBe('lifehub.lock');
    activateSpace(null);
    expect(() => scopedKey('lock')).toThrow();
  });
});
