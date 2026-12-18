const regionNames = (() => {
  try {
    return new Intl.DisplayNames(['fr'], { type: 'region' });
  } catch {
    return null;
  }
})();

/** « RO » → « Roumanie » (le code tel quel si inconnu). */
export function countryLabel(code: string): string {
  try {
    return regionNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Minuscules sans accents, pour comparer « Zoé » et « zoe ». */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Comme normalizeText, mais caractère par caractère : la chaîne garde la même longueur,
 * donc un index trouvé dans la version normalisée vaut aussi dans l'original.
 */
export function foldSameLength(text: string): string {
  let out = '';
  for (const ch of text) {
    const base = ch.normalize('NFD')[0] ?? ch;
    const folded = ch === '’' ? "'" : base.toLowerCase();
    // Les caractères hors BMP (emoji) prennent 2 unités : on garde la même longueur.
    out += folded.length === ch.length ? folded : ch;
  }
  return out;
}
