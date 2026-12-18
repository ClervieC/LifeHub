/**
 * Logique pure du module Amis : anniversaires, listes, recherche et filtres.
 * Aucune dépendance à la base ou à l'UI (testée unitairement).
 */
import { formatLocalDate, type LocalDate } from '../../core/dates/local';
import type { ContactType, LikeKind } from './schema';

// ---------------------------------------------------------------------------
// Texte

/** Minuscules sans accents, pour comparer « Zoé » et « zoe ». */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** « Promo 2015, voyage Japon » → ['Promo 2015', 'voyage Japon'] (sans doublons, insensible à la casse). */
export function splitList(text: string, separator: RegExp = /[,;\n]/): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(separator)) {
    const item = raw.trim().replace(/\s+/g, ' ');
    const key = normalize(item);
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Une entrée par ligne (goûts, idées cadeaux). */
export function splitLines(text: string): string[] {
  return splitList(text, /\n/);
}

// ---------------------------------------------------------------------------
// Anniversaires

export interface Birthday {
  day: number;
  month: number;
  year: number | null;
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(month: number, year: number | null): number {
  if (month === 2) return year === null || isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidBirthday(b: Birthday, currentYear = new Date().getFullYear()): boolean {
  if (!Number.isInteger(b.month) || b.month < 1 || b.month > 12) return false;
  if (b.year !== null && (!Number.isInteger(b.year) || b.year < 1900 || b.year > currentYear)) {
    return false;
  }
  return Number.isInteger(b.day) && b.day >= 1 && b.day <= daysInMonth(b.month, b.year);
}

/**
 * Saisie rapide : « 12/05 », « 12/5/1990 », « 12.05.90 », « 1990-05-12 ».
 * Renvoie null si vide, 'invalid' si illisible ou date impossible.
 */
export function parseBirthday(
  input: string,
  currentYear = new Date().getFullYear(),
): Birthday | null | 'invalid' {
  // « 12/05/ » : séparateur ajouté par le masque de saisie, année pas encore tapée.
  const text = input.trim().replace(/[/.\- ]+$/, '');
  if (!text) return null;
  let b: Birthday | null = null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const fr = /^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{2}|\d{4}))?$/.exec(text);
  if (iso) b = { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  else if (fr) {
    let year = fr[3] ? Number(fr[3]) : null;
    // Année sur 2 chiffres : « 90 » → 1990, « 05 » → 2005.
    if (year !== null && fr[3]!.length === 2) {
      year += year > currentYear % 100 ? 1900 : 2000;
    }
    b = { day: Number(fr[1]), month: Number(fr[2]), year };
  }
  return b && isValidBirthday(b, currentYear) ? b : 'invalid';
}

/** Saisie pas finie (« 1 », « 12/0 », « 12/05/19 »…) : pas encore d'erreur à afficher. */
export function isBirthdayInProgress(input: string): boolean {
  return /^(\d?|\d{2}\/\d?|\d{2}\/\d{2}\/(\d|\d{3}))$/.test(input.trim());
}

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** Valeur du champ de saisie : « 12/05/1990 » ou « 12/05 ». */
export function birthdayInput(b: Birthday | null): string {
  if (!b) return '';
  const dm = `${String(b.day).padStart(2, '0')}/${String(b.month).padStart(2, '0')}`;
  return b.year ? `${dm}/${b.year}` : dm;
}

/** « 12 mai 1990 », « 1er mai ». */
export function formatBirthday(b: Birthday): string {
  const day = b.day === 1 ? '1er' : String(b.day);
  return `${day} ${MONTHS[b.month - 1]}${b.year ? ` ${b.year}` : ''}`;
}

/** « Anniversaire de Zoé », « Anniversaire d’Ana » (élision devant une voyelle). */
export function birthdayTitle(name: string): string {
  return /^[aeiouyàâäéèêëîïôöùûü]/i.test(name)
    ? `Anniversaire d’${name}`
    : `Anniversaire de ${name}`;
}

/** Date de début de l'événement annuel : l'année de naissance, sinon 2000 (bissextile, pour le 29/02). */
export function birthdayStart(b: Birthday): LocalDate {
  return formatLocalDate(b.year ?? 2000, b.month, b.day);
}

/** Âge à une date donnée (null si année inconnue). */
export function ageOn(b: Birthday, today: LocalDate): number | null {
  if (!b.year) return null;
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const before = m < b.month || (m === b.month && d < b.day);
  return y - b.year - (before ? 1 : 0);
}

/** Jours avant le prochain anniversaire (0 = aujourd'hui). 29/02 fêté le 28/02 les autres années. */
export function daysUntilBirthday(b: Birthday, today: LocalDate): number {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const todayUtc = Date.UTC(y, m - 1, d);
  const at = (year: number) => {
    const day = b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day;
    return Date.UTC(year, b.month - 1, day);
  };
  let next = at(y);
  if (next < todayUtc) next = at(y + 1);
  return Math.round((next - todayUtc) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Fiches

export interface ContactInput {
  type: ContactType;
  value: string;
  preferred: boolean;
}

export interface CityRef {
  name: string;
  /** Code pays ISO (« FR »). */
  country: string;
  region?: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
}

/** Valeurs du formulaire (création et modification). */
export interface FriendInput {
  firstName: string;
  lastName: string;
  nickname: string;
  photoUri: string | null;
  birthday: Birthday | null;
  city: CityRef | null;
  groups: string[];
  languages: string[];
  howWeMet: string;
  metSince: string;
  contacts: ContactInput[];
  /** Adresse postale en clair (chiffrée à l'enregistrement). */
  address: string;
  likes: Record<LikeKind, string[]>;
  tags: string[];
  /** « Donner des nouvelles tous les N jours » (null = pas suivi). */
  contactEveryDays: number | null;
}

export function emptyFriendInput(): FriendInput {
  return {
    firstName: '',
    lastName: '',
    nickname: '',
    photoUri: null,
    birthday: null,
    city: null,
    groups: [],
    languages: [],
    howWeMet: '',
    metSince: '',
    contacts: [],
    address: '',
    likes: { like: [], dislike: [], allergy: [], gift: [] },
    tags: [],
    contactEveryDays: null,
  };
}

/** Ligne de la liste des amis. */
export interface FriendSummary {
  id: string;
  firstName: string;
  lastName: string | null;
  nickname: string | null;
  photoUri: string | null;
  birthday: Birthday | null;
  city: string | null;
  country: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  groups: string[];
  tags: string[];
  contactEveryDays: number | null;
  /** Date (« YYYY-MM-DD ») des dernières nouvelles notées, ou null. */
  lastContact: string | null;
}

export function displayName(f: { firstName: string; lastName: string | null }): string {
  return [f.firstName, f.lastName].filter(Boolean).join(' ');
}

export function initials(f: { firstName: string; lastName: string | null }): string {
  return ((f.firstName[0] ?? '') + (f.lastName?.[0] ?? '')).toUpperCase();
}

export interface FriendFilters {
  query: string;
  group: string | null;
  country: string | null;
  tag: string | null;
}

/** Texte de recherche d'une fiche : nom, surnom, ville, pays, groupes, tags. */
function haystack(f: FriendSummary, countryName: (code: string) => string): string {
  return normalize(
    [
      f.firstName,
      f.lastName,
      f.nickname,
      f.city,
      f.country ? countryName(f.country) : null,
      ...f.groups,
      ...f.tags,
    ]
      .filter(Boolean)
      .join(' '),
  );
}

/**
 * Recherche instantanée : chaque mot tapé doit commencer un mot de la fiche
 * (« ma du » trouve « Marie Dupont »). Triée par prénom.
 */
export function filterFriends(
  friends: readonly FriendSummary[],
  filters: FriendFilters,
  countryName: (code: string) => string = (c) => c,
): FriendSummary[] {
  const terms = normalize(filters.query).split(/\s+/).filter(Boolean);
  const eq = (a: string, b: string) => normalize(a) === normalize(b);
  return friends
    .filter((f) => {
      if (filters.group && !f.groups.some((g) => eq(g, filters.group!))) return false;
      if (filters.tag && !f.tags.some((t) => eq(t, filters.tag!))) return false;
      if (filters.country && f.country !== filters.country) return false;
      if (terms.length === 0) return true;
      const words = haystack(f, countryName).split(/[\s'’-]+/);
      return terms.every((term) => words.some((w) => w.startsWith(term)));
    })
    .sort((a, b) => normalize(displayName(a)).localeCompare(normalize(displayName(b))));
}

/** Valeurs distinctes (groupes, tags, pays) pour les puces de filtre, triées par fréquence. */
export function facetValues(values: readonly (string | null)[]): string[] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const v of values) {
    if (!v) continue;
    const key = normalize(v);
    const entry = counts.get(key) ?? { label: v, n: 0 };
    entry.n++;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    .map((e) => e.label);
}
