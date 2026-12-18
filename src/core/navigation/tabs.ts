import type { Href } from 'expo-router';

import type { IconName } from '../ui/Icon';
import { MODULE_ACCENTS, type AccentName } from '../ui/theme/tokens';

export interface TabDefinition {
  /** Nom de la route dans src/app/(tabs). */
  name: 'index' | 'calendar' | 'friends' | 'modules' | 'settings';
  href: Href;
  label: string;
  icon: IconName;
  /** Couleur de l'onglet actif. */
  accent: AccentName;
}

/** Onglets principaux, partagés par la navigation native et la navigation web. */
export const TABS: readonly TabDefinition[] = [
  { name: 'index', href: '/', label: 'Aujourd’hui', icon: 'today', accent: MODULE_ACCENTS.today },
  {
    name: 'calendar',
    href: '/calendar',
    label: 'Calendrier',
    icon: 'calendar_month',
    accent: MODULE_ACCENTS.calendar,
  },
  {
    name: 'friends',
    href: '/friends',
    label: 'Amis',
    icon: 'group',
    accent: MODULE_ACCENTS.friends,
  },
  {
    name: 'modules',
    href: '/modules',
    label: 'Modules',
    icon: 'apps',
    accent: MODULE_ACCENTS.modules,
  },
  {
    name: 'settings',
    href: '/settings',
    label: 'Réglages',
    icon: 'settings',
    accent: MODULE_ACCENTS.settings,
  },
];
