/**
 * Fond de carte du monde, embarqué (public/data/world-v1.json, généré par
 * scripts/build-world.mjs) : aucune tuile chargée depuis un serveur tiers, carte hors ligne.
 */
export const WORLD_URL = '/data/world-v1.json';

export interface WorldMap {
  width: number;
  height: number;
  countries: { name: string; d: string }[];
}

let loading: Promise<WorldMap> | null = null;

/** Charge le fond de carte une seule fois (~120 Ko, gardé en cache par le service worker). */
export function loadWorld(): Promise<WorldMap> {
  loading ??= fetch(WORLD_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`Carte indisponible (${r.status})`);
      return r.json() as Promise<WorldMap>;
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}
