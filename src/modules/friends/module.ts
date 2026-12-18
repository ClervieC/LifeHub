/** Déclaration du module Amis dans le registre (src/modules/registry.ts). */
import { inArray } from 'drizzle-orm';

import type { ModuleDefinition, QuickAction } from '../../core/modules/types';
import { MODULE_ACCENTS } from '../../core/ui/theme/tokens';
import { openContactUrl } from './actions';
import { CONTACT_ICONS, contactUrl } from './contacts';
import { CATCH_UP_ENTITY } from './queries';
import { contactMethod } from './schema';

/** Ordre de préférence pour « Écrire » quand aucun moyen n'est marqué préféré. */
const WRITE_ORDER = ['whatsapp', 'instagram', 'email', 'phone', 'other'] as const;

export const friendsModule: ModuleDefinition = {
  id: 'friends',
  name: 'Amis',
  description: 'Fiches, anniversaires, carte',
  icon: 'group',
  accent: MODULE_ACCENTS.friends,
  href: '/friends',
  encryptedFields: [{ table: 'postal_address', column: 'address_encrypted' }],
  eventKinds: [
    { entityType: 'person', label: 'Anniversaire', icon: 'cake' },
    {
      entityType: CATCH_UP_ENTITY,
      label: 'Donner des nouvelles',
      icon: 'hourglass_bottom',
      onlyOnTheDay: true,
    },
  ],

  linkTo(ref) {
    if (ref.type === 'person') {
      return ref.relation === 'friend'
        ? { pathname: '/friends/[id]', params: { id: ref.id } }
        : null;
    }
    if (ref.type === 'place') return { pathname: '/friends/map', params: { place: ref.id } };
    if (ref.sourceModule !== 'friends') return null;
    if (ref.entityType === 'person' && ref.entityId) {
      return { pathname: '/friends/[id]', params: { id: ref.entityId } };
    }
    if (ref.entityType === CATCH_UP_ENTITY) return '/friends/catch-up';
    return null;
  },

  /** Anniversaires : « Écrire » ouvre le moyen de contact préféré. */
  async quickActions(db, items) {
    const birthdays = items.filter(
      (i) =>
        i.event.sourceModule === 'friends' && i.event.entityType === 'person' && i.event.entityId,
    );
    const actions = new Map<string, QuickAction[]>();
    if (birthdays.length === 0) return actions;
    const ids = [...new Set(birthdays.map((i) => i.event.entityId!))];
    const contacts = await db
      .select()
      .from(contactMethod)
      .where(inArray(contactMethod.personId, ids));

    for (const item of birthdays) {
      const own = contacts.filter((c) => c.personId === item.event.entityId);
      const candidates = [
        ...own.filter((c) => c.preferred),
        ...WRITE_ORDER.flatMap((t) => own.filter((c) => c.type === t)),
      ];
      const best = candidates.find((c) => contactUrl(c.type, c.value));
      if (!best) continue;
      const url = contactUrl(best.type, best.value)!;
      actions.set(item.key, [
        {
          label: best.type === 'phone' ? 'Appeler' : 'Écrire',
          icon: CONTACT_ICONS[best.type],
          onPress: () => openContactUrl(url),
        },
      ]);
    }
    return actions;
  },
};
