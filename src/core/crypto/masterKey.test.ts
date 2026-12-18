import { describe, expect, it } from 'vitest';

import { decryptText, encryptText } from './keyStore';
import {
  changePassphrase,
  createKeyring,
  DEFAULT_KDF,
  isKeyring,
  parseRecoveryCode,
  unlockKeyring,
  WrongSecretError,
  type KdfParams,
} from './masterKey';

// Paramètres Argon2id allégés pour les tests (ceux de l'appli sont dans le trousseau).
const FAST: KdfParams = { name: 'argon2id', memoryKiB: 1024, iterations: 1, parallelism: 1 };
const PHRASE = 'cheval agrafe batterie correcte';

describe('clé maître', () => {
  it('phrase de passe et code de récupération ouvrent la même clé', async () => {
    const { keyring, key, recoveryCode } = await createKeyring(PHRASE, FAST);
    expect(isKeyring(keyring)).toBe(true);
    expect(recoveryCode).toMatch(/^LH(-[0-9A-HJKMNP-TV-Z]{5}){5}$/);
    // Le trousseau ne contient ni la phrase ni le code.
    const json = JSON.stringify(keyring);
    expect(json).not.toContain('cheval');
    expect(json).not.toContain(recoveryCode.slice(3, 8));

    const sealed = await encryptText(key, 'secret');
    const byPhrase = await unlockKeyring(keyring, `  ${PHRASE} `);
    const byCode = await unlockKeyring(keyring, recoveryCode.toLowerCase().replace(/-/g, ' '));
    expect(await decryptText(byPhrase, sealed)).toBe('secret');
    expect(await decryptText(byCode, sealed)).toBe('secret');
    // Non exportable : jamais lisible en clair.
    expect(byPhrase.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', byPhrase)).rejects.toThrow();
  });

  it('refuse une mauvaise phrase, un mauvais code, un trousseau modifié', async () => {
    const { keyring } = await createKeyring(PHRASE, FAST);
    await expect(unlockKeyring(keyring, 'cheval agrafe batterie correcté')).rejects.toBeInstanceOf(
      WrongSecretError,
    );
    const other = await createKeyring(PHRASE, FAST);
    await expect(unlockKeyring(keyring, other.recoveryCode)).rejects.toBeInstanceOf(
      WrongSecretError,
    );
    // Identifiant de clé lié à l'enveloppe.
    await expect(unlockKeyring({ ...keyring, keyId: 'autre' }, PHRASE)).rejects.toBeInstanceOf(
      WrongSecretError,
    );
  });

  it('refuse une phrase trop courte', async () => {
    await expect(createKeyring('court', FAST)).rejects.toThrow(/au moins 8/);
  });

  it('changer de phrase garde la même clé et le même code', async () => {
    const { keyring, key, recoveryCode } = await createKeyring(PHRASE, FAST);
    const sealed = await encryptText(key, 'secret');
    const next = await changePassphrase(keyring, PHRASE, 'une toute nouvelle phrase', FAST);
    expect(next.keyId).toBe(keyring.keyId);
    expect(next.kdf.salt).not.toBe(keyring.kdf.salt);
    await expect(unlockKeyring(next, PHRASE)).rejects.toBeInstanceOf(WrongSecretError);
    expect(await decryptText(await unlockKeyring(next, 'une toute nouvelle phrase'), sealed)).toBe(
      'secret',
    );
    expect(await decryptText(await unlockKeyring(next, recoveryCode), sealed)).toBe('secret');
    // Le code de récupération remplace l'ancienne phrase oubliée.
    await expect(changePassphrase(keyring, 'oubliée', 'nouvelle phrase', FAST)).rejects.toThrow();
    await expect(
      changePassphrase(keyring, recoveryCode, 'nouvelle phrase', FAST),
    ).resolves.toMatchObject({ keyId: keyring.keyId });
  });

  it('code de récupération : saisie tolérante', () => {
    expect(parseRecoveryCode('LH-ABCDE-FGHJK-MNPQR-STVWX-YZ012')).toBe('ABCDEFGHJKMNPQRSTVWXYZ012');
    expect(parseRecoveryCode('lh abcde fghjk mnpqr stvwx yzo12')).toBe('ABCDEFGHJKMNPQRSTVWXYZ012');
    expect(parseRecoveryCode('abcde')).toBeNull();
    expect(parseRecoveryCode('une phrase de passe normale')).toBeNull();
  });

  it('paramètres par défaut : Argon2id 64 Mo, 3 passes', () => {
    expect(DEFAULT_KDF).toEqual({
      name: 'argon2id',
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
    });
  });
});
