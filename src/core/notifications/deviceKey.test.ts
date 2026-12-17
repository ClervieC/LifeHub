import { describe, expect, it } from 'vitest';

import { decryptPayload, encryptPayload } from './deviceKey';
import { isIOS, urlBase64ToUint8Array } from './push';

const newKey = () =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

describe('chiffrement des notifications', () => {
  it('aller-retour avec accents et retours à la ligne', async () => {
    const key = await newKey();
    const message = { title: '2 rappels ce matin', body: 'Anniversaire de Zoé\nDîner, demain.' };
    const blob = await encryptPayload(key, message);
    expect(blob).not.toContain('Zoé');
    expect(await decryptPayload(key, blob)).toEqual(message);
  });

  it('IV aléatoire : deux chiffrements du même texte diffèrent', async () => {
    const key = await newKey();
    expect(await encryptPayload(key, 'x')).not.toBe(await encryptPayload(key, 'x'));
  });

  it('une autre clé ne peut pas déchiffrer', async () => {
    const blob = await encryptPayload(await newKey(), { title: 'secret' });
    await expect(decryptPayload(await newKey(), blob)).rejects.toThrow();
  });

  it('un rappel chargé reste sous la limite de 3000 caractères du serveur', async () => {
    const key = await newKey();
    const blob = await encryptPayload(key, {
      title: 'é'.repeat(100),
      body: 'é'.repeat(800),
      url: '/',
      tag: '2026-12-17-morning',
    });
    expect(blob.length).toBeLessThanOrEqual(3000);
  });
});

describe('push', () => {
  it('décode une clé VAPID base64url', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID_-8'))).toEqual([1, 2, 3, 255, 239]);
  });

  it('détecte iPhone et iPad (y compris iPad « Macintosh » tactile)', () => {
    expect(isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true);
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
  });
});
