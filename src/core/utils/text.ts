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

/**
 * Masque de saisie « JJ/MM/AAAA » pour les pavés numériques sans « / » (iPhone) :
 * le « / » s'ajoute après le jour et le mois. Un « / » (ou « . », « - ») tapé après un
 * seul chiffre complète avec un 0 (« 1/ » → « 01/ »). En effaçant, le « / » final s'en va
 * avec le chiffre, pour ne pas bloquer la touche effacer.
 */
export function maskDateInput(next: string, previous = ''): string {
  if (/^\d{4}-/.test(next.trim())) return next; // AAAA-MM-JJ collé : laissé tel quel
  const deleting = next.length < previous.length;
  const parts = [''];
  for (const ch of next) {
    const i = parts.length - 1;
    if (/\d/.test(ch)) {
      if (parts[i]!.length < (i < 2 ? 2 : 4)) parts[i] += ch;
      else if (i < 2) parts.push(ch);
    } else if (/[/.\- ]/.test(ch) && i < 2 && parts[i]!.length > 0) {
      parts[i] = parts[i]!.padStart(2, '0');
      parts.push('');
    }
  }
  let out = parts.join('/');
  if (deleting) return out.replace(/\/$/, '');
  if (parts.length < 3 && parts[parts.length - 1]!.length === 2) out += '/';
  return out;
}
