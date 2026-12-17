import type { Href } from 'expo-router';

import type { IconName } from '../ui/Icon';

export interface TabDefinition {
  /** Nom de la route dans src/app/(tabs). */
  name: 'index' | 'friends' | 'modules' | 'settings';
  href: Href;
  label: string;
  icon: IconName;
}

/** Onglets principaux, partagés par la navigation native et la navigation web. */
export const TABS: readonly TabDefinition[] = [
  { name: 'index', href: '/', label: 'Aujourd’hui', icon: 'today' },
  { name: 'friends', href: '/friends', label: 'Amis', icon: 'group' },
  {
    name: 'modules',
    href: '/modules',
    label: 'Modules',
    icon: 'apps',
  },
  {
    name: 'settings',
    href: '/settings',
    label: 'Réglages',
    icon: 'settings',
  },
];
