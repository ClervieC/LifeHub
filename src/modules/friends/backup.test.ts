/** Étape 6 : une fiche d'ami (adresse chiffrée comprise) survit à sauvegarde + restauration. */
import { describe, expect, it } from 'vitest';

import { reencryptDeviceFields } from '../../core/backup/fields';
import { decodeBackup, encodeBackup, readBackupHeader } from '../../core/backup/format';
import { exportSnapshot, restoreSnapshot } from '../../core/backup/snapshot';
import { createFieldCipher } from '../../core/crypto/fieldCipher';
import { createKeyring, unlockKeyring } from '../../core/crypto/masterKey';
import { createTestDatabase } from '../../core/db/testing';
import { emptyFriendInput } from './model';
import { friendsModule } from './module';
import { getFriend, saveFriend } from './queries';

describe('module Amis : sauvegarde', () => {
  it('nouvel appareil : tout revient avec la phrase de passe', async () => {
    const source = await createTestDatabase();
    const device = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const id = await saveFriend(source.db, createFieldCipher(device), {
      ...emptyFriendInput(),
      firstName: 'Zoé',
      birthday: { day: 24, month: 12, year: 1990 },
      address: '12 rue de la Paix\n69002 Lyon',
    });

    // Création de la phrase de passe : l'adresse passe de v1 à v2.
    const { keyring, key, recoveryCode } = await createKeyring('ma phrase de passe', {
      name: 'argon2id',
      memoryKiB: 1024,
      iterations: 1,
      parallelism: 1,
    });
    const fields = friendsModule.encryptedFields!;
    expect(await reencryptDeviceFields(source.sqlite, fields, createFieldCipher(device, key))).toBe(
      1,
    );
    const file = await encodeBackup(await exportSnapshot(source.sqlite), key, {
      app: '1',
      createdAt: '2026-12-18T09:30:00.000Z',
      keyring,
    });

    // Nouvel appareil : pas de clé de l'appareil d'origine, seulement le code de récupération.
    const target = await createTestDatabase();
    const restoredKey = await unlockKeyring(readBackupHeader(file).keyring, recoveryCode);
    await restoreSnapshot(target.sqlite, await decodeBackup(file, restoredKey));
    const other = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const detail = await getFriend(target.db, createFieldCipher(other, restoredKey), id);
    expect(detail?.input).toMatchObject({
      firstName: 'Zoé',
      address: '12 rue de la Paix\n69002 Lyon',
      birthday: { day: 24, month: 12, year: 1990 },
    });
    expect(detail?.addressUnreadable).toBe(false);
  });
});
