import type { Db } from '../db/client';
import { scheduleSync } from '../notifications';
import type { ModuleDefinition, QuickAction } from '../modules/types';
import type { AgendaItem } from './agenda';
import { deleteEvent } from './queries';

/**
 * Actions rapides de chaque ligne : celles des modules (« Écrire » pour un anniversaire…)
 * et « Fait » pour un événement ponctuel de l'agenda (mis à la corbeille, restaurable).
 */
export async function loadQuickActions(
  db: Db,
  items: readonly AgendaItem[],
  modules: readonly ModuleDefinition[],
  onChange: () => void,
): Promise<Map<string, QuickAction[]>> {
  const all = new Map<string, QuickAction[]>();
  const add = (key: string, actions: QuickAction[]) =>
    all.set(key, [...(all.get(key) ?? []), ...actions]);

  const results = await Promise.all(
    modules.map(async (m) => {
      if (!m.quickActions) return new Map<string, QuickAction[]>();
      try {
        return await m.quickActions(
          db,
          items.filter((i) => i.event.sourceModule === m.id),
        );
      } catch {
        return new Map<string, QuickAction[]>(); // un module en erreur ne bloque pas l'agenda
      }
    }),
  );
  for (const map of results) for (const [key, actions] of map) add(key, actions);

  for (const item of items) {
    if (item.event.sourceModule !== 'core' || item.event.rrule || item.advance) continue;
    add(item.key, [
      {
        label: 'Fait',
        icon: 'check',
        onPress: () => {
          void deleteEvent(db, item.event.id).then(() => {
            scheduleSync(db);
            onChange();
          });
        },
      },
    ]);
  }
  return all;
}
