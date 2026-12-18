/**
 * Registre des modules (voir src/core/modules/types.ts). Ajouter un module = l'ajouter ici.
 * Les modules sans `href` sont affichés « Bientôt » dans l'écran Modules.
 */
import type { ModuleDefinition } from '../core/modules/types';
import { MODULE_ACCENTS } from '../core/ui/theme/tokens';
import { friendsModule } from './friends/module';

export const MODULES: readonly ModuleDefinition[] = [
  friendsModule,
  {
    id: 'family',
    name: 'Famille',
    description: 'Bientôt',
    icon: 'family_restroom',
    accent: MODULE_ACCENTS.family,
  },
  {
    id: 'pets',
    name: 'Animaux',
    description: 'Bientôt',
    icon: 'pets',
    accent: MODULE_ACCENTS.pets,
  },
  {
    id: 'home',
    name: 'Logement',
    description: 'Bientôt',
    icon: 'home',
    accent: MODULE_ACCENTS.home,
  },
];
