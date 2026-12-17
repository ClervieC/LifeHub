import { describe, expect, it } from 'vitest';

import { createFieldCipher, isEncrypted } from './fieldCipher';

const newKey = () =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

describe('chiffrement des champs', () => {
  it('aller-retour, préfixe de version, texte illisible', async () => {
    const cipher = createFieldCipher(await newKey());
    const address = '12 rue de la Paix\nBât. B\n69002 Lyon';
    const stored = await cipher.encrypt(address);
    expect(isEncrypted(stored)).toBe(true);
    expect(stored).not.toContain('Paix');
    expect(await cipher.decrypt(stored)).toBe(address);
  });

  it('refuse une autre clé, une valeur modifiée ou en clair', async () => {
    const stored = await createFieldCipher(await newKey()).encrypt('secret');
    const other = createFieldCipher(await newKey());
    await expect(other.decrypt(stored)).rejects.toThrow();
    const cipher = createFieldCipher(await newKey());
    const mine = await cipher.encrypt('secret');
    const tampered = mine.slice(0, -4) + (mine.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    await expect(cipher.decrypt(tampered)).rejects.toThrow();
    await expect(cipher.decrypt('secret')).rejects.toThrow(/Format/);
  });
});
