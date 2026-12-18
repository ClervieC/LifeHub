/**
 * Recherche globale sur le modèle commun : personnes, notes, lieux, événements.
 * Filtrage en JS (accents et casse ignorés : SQLite ne sait pas retirer les accents).
 * Volume visé : quelques milliers de lignes, lues hors corbeille uniquement.
 */
import { isNull } from 'drizzle-orm';

import type { Db } from '../db/client';
import { event, note, person, place } from '../db/schema';
import { countryLabel, normalizeText } from '../utils/text';

export type SearchKind = 'person' | 'note' | 'place' | 'event';

/** Ce qu'ouvre un résultat ; un module du registre sait en faire une page. */
export interface EntityRef {
  type: 'person' | 'place' | 'event';
  id: string;
  /** Personne : friend, family… */
  relation?: string;
  /** Événement : module d'origine et entité liée. */
  sourceModule?: string;
  entityType?: string | null;
  entityId?: string | null;
}

export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle: string | null;
  /** Personnes : photo. */
  photoUri?: string | null;
  target: EntityRef | null;
}

export interface SearchGroup {
  kind: SearchKind;
  title: string;
  results: SearchResult[];
}

const GROUP_TITLES: Record<SearchKind, string> = {
  person: 'Personnes',
  note: 'Notes',
  place: 'Lieux',
  event: 'Événements',
};

export const SEARCH_LIMIT_PER_GROUP = 8;

/** Score : null si un mot manque, plus petit = meilleur (début du texte, puis début de mot). */
export function matchScore(haystack: string, words: readonly string[]): number | null {
  const text = normalizeText(haystack);
  let score = 0;
  for (const w of words) {
    const i = text.indexOf(w);
    if (i < 0) return null;
    score += i === 0 ? 0 : /[\s'’(-]/.test(text[i - 1]!) ? 1 : 2;
  }
  return score;
}

export function searchWords(query: string): string[] {
  return normalizeText(query).split(/\s+/).filter(Boolean);
}

const name = (p: { firstName: string; lastName: string | null }) =>
  [p.firstName, p.lastName].filter(Boolean).join(' ');

function excerpt(body: string, words: readonly string[], size = 90): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  const i = Math.max(0, normalizeText(flat).indexOf(words[0] ?? ''));
  const start = Math.max(0, i - 30);
  const cutText = flat.slice(start, start + size);
  return `${start > 0 ? '…' : ''}${cutText}${start + size < flat.length ? '…' : ''}`;
}

function ranked<T>(items: { score: number | null; label: string; value: T }[]): T[] {
  return items
    .filter((i): i is { score: number; label: string; value: T } => i.score !== null)
    .sort((a, b) => a.score - b.score || a.label.localeCompare(b.label, 'fr'))
    .slice(0, SEARCH_LIMIT_PER_GROUP)
    .map((i) => i.value);
}

/** Résultats groupés par type (groupes vides omis). Requête vide → aucun résultat. */
export async function searchAll(db: Db, query: string): Promise<SearchGroup[]> {
  const words = searchWords(query);
  if (words.length === 0) return [];

  const [people, notes, places, events] = await Promise.all([
    db.select().from(person).where(isNull(person.deletedAt)),
    db.select().from(note).where(isNull(note.deletedAt)),
    db.select().from(place).where(isNull(place.deletedAt)),
    db.select().from(event).where(isNull(event.deletedAt)),
  ]);
  const peopleById = new Map(people.map((p) => [p.id, p]));

  const personResults = ranked(
    people.map((p) => ({
      score: matchScore([name(p), p.nickname].filter(Boolean).join(' '), words),
      label: name(p),
      value: {
        kind: 'person' as const,
        id: p.id,
        title: name(p),
        subtitle: p.nickname,
        photoUri: p.photoUri,
        target: { type: 'person' as const, id: p.id, relation: p.relation },
      },
    })),
  );

  const noteResults = ranked(
    notes.flatMap((n) => {
      // Note d'une personne à la corbeille : masquée avec elle.
      const owner = n.entityType === 'person' && n.entityId ? peopleById.get(n.entityId) : null;
      if (n.entityType === 'person' && !owner) return [];
      return [
        {
          score: matchScore(n.body, words),
          label: n.body,
          value: {
            kind: 'note' as const,
            id: n.id,
            title: excerpt(n.body, words),
            subtitle: owner ? name(owner) : null,
            target: owner
              ? { type: 'person' as const, id: owner.id, relation: owner.relation }
              : null,
          },
        },
      ];
    }),
  );

  const placeResults = ranked(
    places.map((p) => ({
      score: matchScore([p.name, p.city].filter(Boolean).join(' '), words),
      label: p.name,
      value: {
        kind: 'place' as const,
        id: p.id,
        title: p.name,
        subtitle:
          [p.city !== p.name ? p.city : null, p.country ? countryLabel(p.country) : null]
            .filter(Boolean)
            .join(', ') || null,
        target: { type: 'place' as const, id: p.id },
      },
    })),
  );

  const eventResults = ranked(
    events.map((e) => ({
      score: matchScore(e.title, words),
      label: e.title,
      value: {
        kind: 'event' as const,
        id: e.id,
        title: e.title,
        subtitle: e.startAt,
        target: {
          type: 'event' as const,
          id: e.id,
          sourceModule: e.sourceModule,
          entityType: e.entityType,
          entityId: e.entityId,
        },
      },
    })),
  );

  const groups: SearchGroup[] = [
    { kind: 'person', title: GROUP_TITLES.person, results: personResults },
    { kind: 'note', title: GROUP_TITLES.note, results: noteResults },
    { kind: 'place', title: GROUP_TITLES.place, results: placeResults },
    { kind: 'event', title: GROUP_TITLES.event, results: eventResults },
  ];
  return groups.filter((g) => g.results.length > 0);
}
