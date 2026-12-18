/**
 * Registre des modules : chaque module se déclare une fois (nom, icône, couleur, types
 * d'événements, liens, actions rapides). Aujourd'hui, le calendrier, la recherche et
 * l'écran Modules lisent ce registre : le cœur ne connaît aucun module par son nom.
 *
 * La liste réelle est dans src/modules/registry.ts ; les routes la passent aux écrans.
 */
import type { Href } from 'expo-router';

import type { AgendaEvent, AgendaItem } from '../agenda/agenda';
import type { EncryptedField } from '../backup/fields';
import type { Db } from '../db/client';
import type { EntityRef } from '../search/search';
import type { IconName } from '../ui/Icon';
import { MODULE_ACCENTS, type AccentName } from '../ui/theme/tokens';

export interface QuickAction {
  label: string;
  icon: IconName;
  onPress: () => void;
}

/** Un type d'événement d'un module (event.entity_type). */
export interface EventKind {
  entityType: string | null;
  label: string;
  icon: IconName;
  /**
   * Rappel plutôt qu'événement (« Donner des nouvelles » chaque dimanche) : affiché dans
   * Aujourd'hui seulement le jour même, pas dans les sections à venir.
   */
  onlyOnTheDay?: boolean;
}

export interface ModuleDefinition {
  /** Identique à event.source_module. */
  id: string;
  name: string;
  description: string;
  icon: IconName;
  accent: AccentName;
  /** Page d'accueil du module ; absent = « bientôt ». */
  href?: Href;
  eventKinds?: EventKind[];
  /** Page à ouvrir pour une entité (résultat de recherche, événement du module), ou null. */
  linkTo?: (ref: EntityRef) => Href | null;
  /** Actions rapides sur les lignes de l'agenda de ce module (clé : AgendaItem.key). */
  quickActions?: (db: Db, items: readonly AgendaItem[]) => Promise<Map<string, QuickAction[]>>;
  /**
   * Colonnes chiffrées avec getFieldCipher() : rechiffrées avec la clé maître à sa création,
   * déchiffrées dans l'export en clair.
   */
  encryptedFields?: EncryptedField[];
}

/** Événements créés depuis Aujourd'hui (source_module « core »). */
export const CORE_MODULE: ModuleDefinition = {
  id: 'core',
  name: 'Agenda',
  description: 'Événements et rappels',
  icon: 'event',
  accent: MODULE_ACCENTS.calendar,
  eventKinds: [{ entityType: null, label: 'Événement', icon: 'event' }],
};

export function moduleOf(modules: readonly ModuleDefinition[], id: string): ModuleDefinition {
  return modules.find((m) => m.id === id) ?? CORE_MODULE;
}

export function eventKind(modules: readonly ModuleDefinition[], event: AgendaEvent): EventKind {
  const kinds = moduleOf(modules, event.sourceModule).eventKinds ?? [];
  return (
    kinds.find((k) => k.entityType === event.entityType) ??
    kinds[0] ?? { entityType: null, label: 'Événement', icon: 'event' }
  );
}

/** Lien d'une entité : d'abord le module d'origine, puis les autres, sinon la fiche événement. */
export function linkFor(modules: readonly ModuleDefinition[], ref: EntityRef): Href | null {
  const owner = ref.sourceModule ? modules.find((m) => m.id === ref.sourceModule) : undefined;
  const ordered = owner ? [owner, ...modules.filter((m) => m !== owner)] : modules;
  for (const m of ordered) {
    const href = m.linkTo?.(ref);
    if (href) return href;
  }
  return ref.type === 'event' ? { pathname: '/event/[id]', params: { id: ref.id } } : null;
}

/** Lien d'une ligne d'agenda. */
export function linkForEvent(
  modules: readonly ModuleDefinition[],
  event: AgendaEvent,
): Href | null {
  return linkFor(modules, {
    type: 'event',
    id: event.id,
    sourceModule: event.sourceModule,
    entityType: event.entityType,
    entityId: event.entityId,
  });
}
