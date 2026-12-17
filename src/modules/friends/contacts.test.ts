import { describe, expect, it } from 'vitest';

import { contactUrl, contactWarning, instagramHandle, internationalDigits } from './contacts';

describe('actions rapides', () => {
  it('WhatsApp exige un numéro international', () => {
    expect(contactUrl('whatsapp', '+33 6 12 34 56 78')).toBe('https://wa.me/33612345678');
    expect(contactUrl('whatsapp', '0040 (721) 234-567')).toBe('https://wa.me/40721234567');
    expect(contactUrl('whatsapp', '06 12 34 56 78')).toBeNull();
    expect(contactWarning('whatsapp', '06 12 34 56 78')).toMatch(/indicatif/);
    expect(internationalDigits('+33')).toBeNull();
  });

  it('Instagram : pseudo, @pseudo ou lien', () => {
    expect(contactUrl('instagram', '@zoe.martin')).toBe('https://instagram.com/zoe.martin');
    expect(contactUrl('instagram', 'https://www.instagram.com/zoe_m/?hl=fr')).toBe(
      'https://instagram.com/zoe_m',
    );
    expect(instagramHandle('pas un pseudo !')).toBeNull();
  });

  it('mail, téléphone, lien, Discord', () => {
    expect(contactUrl('email', 'zoe@exemple.fr')).toBe('mailto:zoe@exemple.fr');
    expect(contactUrl('email', 'zoe@')).toBeNull();
    expect(contactUrl('phone', '06 12 34 56 78')).toBe('tel:0612345678');
    expect(contactUrl('phone', '+40 721 234 567')).toBe('tel:+40721234567');
    expect(contactUrl('other', 'https://exemple.fr/zoe')).toBe('https://exemple.fr/zoe');
    expect(contactUrl('other', 'javascript:alert(1)')).toBeNull();
    expect(contactUrl('discord', 'zoe#1234')).toBeNull();
  });

  it('pas d’avertissement pour un champ vide ou valide', () => {
    expect(contactWarning('email', '')).toBeNull();
    expect(contactWarning('whatsapp', '+40721234567')).toBeNull();
  });
});
