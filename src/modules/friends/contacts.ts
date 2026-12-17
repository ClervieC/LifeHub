/**
 * Moyens de contact : libellés, icônes et liens d'action rapide (WhatsApp, Instagram, mail…).
 */
import type { IconName } from '../../core/ui/Icon';
import type { AccentName } from '../../core/ui/theme/tokens';
import type { ContactType } from './schema';

export const CONTACT_LABELS: Record<ContactType, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  email: 'Mail',
  phone: 'Téléphone',
  discord: 'Discord',
  other: 'Autre',
};

export const CONTACT_ICONS: Record<ContactType, IconName> = {
  whatsapp: 'chat',
  instagram: 'photo_camera',
  email: 'mail',
  phone: 'call',
  discord: 'forum',
  other: 'link',
};

/** Couleur des boutons d'action rapide. */
export const CONTACT_ACCENTS: Record<ContactType, AccentName> = {
  whatsapp: 'mint',
  instagram: 'coral',
  email: 'lavender',
  phone: 'yellow',
  discord: 'lavender',
  other: 'peach',
};

export const CONTACT_PLACEHOLDERS: Record<ContactType, string> = {
  whatsapp: '+33 6 12 34 56 78',
  instagram: '@pseudo',
  email: 'nom@exemple.com',
  phone: '+33 6 12 34 56 78',
  discord: 'pseudo',
  other: 'https://…',
};

/**
 * Numéro au format international, chiffres seulement (« +33 6 12… » → « 33612… »).
 * null si le numéro n'a pas d'indicatif pays (« 06 12… ») : WhatsApp en a besoin.
 */
export function internationalDigits(phone: string): string | null {
  const compact = phone.replace(/[\s().-]/g, '');
  if (compact.startsWith('+')) return /^\+\d{6,15}$/.test(compact) ? compact.slice(1) : null;
  if (compact.startsWith('00')) return /^00\d{6,15}$/.test(compact) ? compact.slice(2) : null;
  return null;
}

/** « @pseudo », « instagram.com/pseudo/ » → « pseudo ». */
export function instagramHandle(value: string): string | null {
  const v = value.trim();
  const fromUrl = /instagram\.com\/([A-Za-z0-9._]+)/i.exec(v);
  const handle = fromUrl ? fromUrl[1]! : v.replace(/^@/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

/** Lien à ouvrir pour contacter quelqu'un, ou null si la valeur ne le permet pas. */
export function contactUrl(type: ContactType, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  switch (type) {
    case 'whatsapp': {
      const digits = internationalDigits(v);
      return digits ? `https://wa.me/${digits}` : null;
    }
    case 'instagram': {
      const handle = instagramHandle(v);
      return handle ? `https://instagram.com/${handle}` : null;
    }
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : null;
    case 'phone': {
      const compact = v.replace(/[\s().-]/g, '');
      return /^\+?\d{3,16}$/.test(compact) ? `tel:${compact}` : null;
    }
    case 'other':
      return /^https?:\/\/\S+$/i.test(v) ? v : null;
    case 'discord':
      return null;
  }
}

/** Avertissement à afficher sous un champ de contact (null si tout va bien). */
export function contactWarning(type: ContactType, value: string): string | null {
  if (!value.trim()) return null;
  if (type === 'whatsapp' && !contactUrl(type, value)) {
    return 'Mets l’indicatif du pays (+33…) pour ouvrir WhatsApp.';
  }
  if ((type === 'instagram' || type === 'email') && !contactUrl(type, value)) {
    return type === 'email' ? 'Adresse mail invalide.' : 'Pseudo Instagram invalide.';
  }
  return null;
}
