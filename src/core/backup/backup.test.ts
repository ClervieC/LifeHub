import { beforeEach, describe, expect, it } from 'vitest';

import { createFieldCipher } from '../crypto/fieldCipher';
import { createKeyring, unlockKeyring, type KdfParams } from '../crypto/masterKey';
import { insertRow } from '../data/entities';
import { event, note, person, reminder } from '../db/schema';
import { createTestDatabase, type TestDatabase } from '../db/testing';
import { reencryptDeviceFields } from './fields';
import {
  backupFileName,
  dateFromFileName,
  decodeBackup,
  encodeBackup,
  readBackupHeader,
} from './format';
import { BackupTooNewError, exportSnapshot, restoreSnapshot } from './snapshot';

const FAST: KdfParams = { name: 'argon2id', memoryKiB: 1024, iterations: 1, parallelism: 1 };
const PHRASE = 'cheval agrafe batterie correcte';
const NOW = '2026-12-18T09:30:00.000Z';

async function fill(t: TestDatabase) {
  const p = await insertRow(t.db, person, { firstName: 'Zoé', lastName: 'Martin' });
  const e = await insertRow(t.db, event, {
    title: 'Anniversaire de Zoé',
    startAt: '2026-12-24',
    allDay: true,
    timezone: 'Europe/Paris',
    rrule: 'FREQ=YEARLY',
    entityType: 'person',
    entityId: p.id,
  });
  await insertRow(t.db, reminder, { eventId: e.id, offsetDays: 7, slot: 'morning' });
  await insertRow(t.db, note, { entityType: 'person', entityId: p.id, body: 'Aime le jazz' });
  return { personId: p.id, eventId: e.id };
}

/** Remplace un texte de l'en-tête par un autre de même longueur, octet par octet. */
function patch(file: Uint8Array<ArrayBuffer>, from: string, to: string) {
  const a = new TextEncoder().encode(from);
  const b = new TextEncoder().encode(to);
  const out = file.slice();
  const at = out.findIndex((_, i) => a.every((byte, j) => out[i + j] === byte));
  if (at < 0 || a.length !== b.length) throw new Error('patch impossible');
  out.set(b, at);
  return out;
}

const count = (t: TestDatabase, table: string) =>
  (t.raw.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('sauvegarde : instantané et fichier .lifehub', () => {
  let source: TestDatabase;

  beforeEach(async () => {
    source = await createTestDatabase();
  });

  it('aller-retour complet : restauration sur une base vide', async () => {
    const { personId, eventId } = await fill(source);
    const { keyring, key } = await createKeyring(PHRASE, FAST);
    const snapshot = await exportSnapshot(source.sqlite);
    expect(snapshot.tables._migrations).toBeUndefined();
    const file = await encodeBackup(snapshot, key, { app: '1.0.0', createdAt: NOW, keyring });

    // Le contenu est illisible, l'en-tête suffit pour retrouver la clé.
    expect(new TextDecoder().decode(file)).not.toContain('Zoé');
    const header = readBackupHeader(file);
    expect(header).toMatchObject({ format: 1, app: '1.0.0', createdAt: NOW });
    const unlocked = await unlockKeyring(header.keyring, PHRASE);

    const target = await createTestDatabase();
    const result = await restoreSnapshot(target.sqlite, await decodeBackup(file, unlocked));
    expect(result.skipped).toEqual([]);
    expect(count(target, 'person')).toBe(1);
    expect(count(target, 'reminder')).toBe(1);
    const restored = target.raw.prepare('SELECT * FROM event').get() as Record<string, unknown>;
    expect(restored).toMatchObject({ id: eventId, entity_id: personId, rrule: 'FREQ=YEARLY' });
    expect(await exportSnapshot(target.sqlite)).toEqual(snapshot);
  });

  it('la restauration remplace tout ce qu’il y avait', async () => {
    await fill(source);
    const snapshot = await exportSnapshot(source.sqlite);
    const target = await createTestDatabase();
    await insertRow(target.db, person, { firstName: 'Ancien' });
    await fill(target);
    await restoreSnapshot(target.sqlite, snapshot);
    const names = target.raw.prepare('SELECT first_name FROM person').all();
    expect(names).toEqual([{ first_name: 'Zoé' }]);
  });

  it('colonnes communes seulement, tables inconnues ignorées', async () => {
    await fill(source);
    const snapshot = await exportSnapshot(source.sqlite);
    snapshot.tables.person = snapshot.tables.person!.map((row) => {
      const { nickname: _dropped, ...rest } = row;
      return { ...rest, colonne_disparue: 'x' };
    });
    snapshot.tables.table_disparue = [{ id: 'x' }];
    const target = await createTestDatabase();
    const result = await restoreSnapshot(target.sqlite, snapshot);
    expect(result.skipped).toEqual(['table_disparue']);
    expect(count(target, 'person')).toBe(1);
  });

  it('refuse une sauvegarde d’une version plus récente', async () => {
    const snapshot = await exportSnapshot(source.sqlite);
    await expect(
      restoreSnapshot(source.sqlite, { ...snapshot, schema: snapshot.schema + 1 }),
    ).rejects.toBeInstanceOf(BackupTooNewError);

    const { keyring, key } = await createKeyring(PHRASE, FAST);
    const file = await encodeBackup(snapshot, key, { app: '9', createdAt: NOW, keyring });
    expect(() => readBackupHeader(patch(file, '"format":1', '"format":2'))).toThrow(/plus récente/);
  });

  it('refuse un fichier altéré, une autre clé, un fichier quelconque', async () => {
    await fill(source);
    const snapshot = await exportSnapshot(source.sqlite);
    const { keyring, key } = await createKeyring(PHRASE, FAST);
    const file = await encodeBackup(snapshot, key, { app: '1', createdAt: NOW, keyring });

    const body = file.slice();
    body[body.length - 5]! ^= 1;
    await expect(decodeBackup(body, key)).rejects.toThrow(/abîmée/);

    // En-tête modifié (date) : authentifié, donc refusé aussi.
    await expect(decodeBackup(patch(file, '2026-12-18', '2025-12-18'), key)).rejects.toThrow(
      /abîmée/,
    );

    const other = await createKeyring(PHRASE, FAST);
    await expect(decodeBackup(file, other.key)).rejects.toThrow(/abîmée/);
    expect(() => readBackupHeader(new TextEncoder().encode('{"tables":{}}'))).toThrow(
      /pas une sauvegarde/,
    );
  });

  it('nom de fichier daté et triable', () => {
    expect(backupFileName(NOW)).toBe('2026-12-18T09-30-00Z.lifehub');
    expect(dateFromFileName('user/2026-12-18T09-30-00Z.lifehub')).toBe(NOW);
    expect(dateFromFileName('autre.txt')).toBeNull();
  });

  it('rechiffre les champs v1 avec la clé maître', async () => {
    const opts = { name: 'AES-GCM', length: 256 } as const;
    const device = await crypto.subtle.generateKey(opts, false, ['encrypt', 'decrypt']);
    const master = (await createKeyring(PHRASE, FAST)).key;
    const before = createFieldCipher(device);
    const p = await insertRow(source.db, person, { firstName: 'Zoé' });
    await insertRow(source.db, note, {
      entityType: 'person',
      entityId: p.id,
      body: await before.encrypt('12 rue de la Paix'),
    });

    const fields = [{ table: 'note', column: 'body' }];
    const after = createFieldCipher(device, master);
    expect(await reencryptDeviceFields(source.sqlite, fields, after)).toBe(1);
    expect(await reencryptDeviceFields(source.sqlite, fields, after)).toBe(0);
    const { body } = source.raw.prepare('SELECT body FROM note').get() as { body: string };
    expect(body).toMatch(/^v2:/);
    // Lisible avec la seule clé maître (nouvel appareil).
    expect(await createFieldCipher(null, master).decrypt(body)).toBe('12 rue de la Paix');
  });
});
