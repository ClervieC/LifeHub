/**
 * « Vie à distance » : qui appeler maintenant, qui est près d'une ville, qui on néglige,
 * statistiques par pays, frise des déménagements. Logique pure (testée), sans base.
 */
import { diffDays, instantToWall, timeZoneOffset, type LocalDate } from '../../core/dates/local';
import { distanceKm, type LatLng } from './geo';

// ---------------------------------------------------------------------------
// Heures du monde

/** Plage où l'on peut appeler sans réveiller personne (heure locale de l'ami). */
export const CALL_WINDOW = { fromHour: 9, toHour: 22 } as const;

export interface CallStatus {
  /** Heure locale « 14:05 ». */
  time: string;
  /** Dans la plage 9h–22h. */
  good: boolean;
  /** Minutes avant le prochain début de plage (0 si `good`). */
  minutesUntilGood: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function callStatus(timeZone: string, now: Date = new Date()): CallStatus {
  const w = instantToWall(now, timeZone);
  const minutes = w.hour * 60 + w.minute;
  const from = CALL_WINDOW.fromHour * 60;
  const to = CALL_WINDOW.toHour * 60;
  const good = minutes >= from && minutes < to;
  return {
    time: `${pad(w.hour)}:${pad(w.minute)}`,
    good,
    minutesUntilGood: good ? 0 : minutes < from ? from - minutes : 24 * 60 - minutes + from,
  };
}

/** « 45 min », « 2 h », « 2 h 30 ». */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${pad(m)}`;
}

export interface ZoneGroup<T> {
  /** Décalage UTC actuel en minutes : les fuseaux à la même heure sont regroupés. */
  offsetMinutes: number;
  /** Un fuseau représentatif (pour l'heure en direct). */
  timeZone: string;
  status: CallStatus;
  /** Villes distinctes du groupe, dans l'ordre d'apparition. */
  cities: string[];
  friends: T[];
}

/**
 * Regroupe les amis par heure locale actuelle (Paris et Berlin ensemble),
 * triés d'ouest en est. Les amis sans fuseau sont ignorés.
 */
export function groupByLocalTime<T extends { timezone: string | null; city: string | null }>(
  friends: readonly T[],
  now: Date = new Date(),
): ZoneGroup<T>[] {
  const groups = new Map<number, ZoneGroup<T>>();
  for (const f of friends) {
    if (!f.timezone) continue;
    let offset: number;
    try {
      offset = Math.round(timeZoneOffset(now, f.timezone) / 60_000);
    } catch {
      continue; // fuseau inconnu du navigateur
    }
    let group = groups.get(offset);
    if (!group) {
      group = {
        offsetMinutes: offset,
        timeZone: f.timezone,
        status: callStatus(f.timezone, now),
        cities: [],
        friends: [],
      };
      groups.set(offset, group);
    }
    group.friends.push(f);
    if (f.city && !group.cities.includes(f.city)) group.cities.push(f.city);
  }
  return [...groups.values()].sort((a, b) => a.offsetMinutes - b.offsetMinutes);
}

// ---------------------------------------------------------------------------
// Qui est près de…

export const DEFAULT_RADIUS_KM = 150;
export const RADIUS_CHOICES_KM = [50, 150, 300, 500] as const;

export interface Nearby<T> {
  friend: T;
  km: number;
}

/** Amis à moins de `radiusKm` de `center`, du plus proche au plus loin. */
export function nearby<T extends { latitude: number | null; longitude: number | null }>(
  friends: readonly T[],
  center: LatLng,
  radiusKm: number = DEFAULT_RADIUS_KM,
): Nearby<T>[] {
  return friends
    .flatMap((friend) =>
      friend.latitude === null || friend.longitude === null
        ? []
        : [
            {
              friend,
              km: distanceKm(center, { latitude: friend.latitude, longitude: friend.longitude }),
            },
          ],
    )
    .filter((n) => n.km <= radiusKm)
    .sort((a, b) => a.km - b.km);
}

/** « 12 km », « 1 250 km », « sur place » sous 1 km. */
export function formatKm(km: number): string {
  if (km < 1) return 'sur place';
  return `${Math.round(km).toLocaleString('fr-FR')} km`;
}

// ---------------------------------------------------------------------------
// Statistiques par pays

export interface CountryStat {
  country: string;
  count: number;
  cities: string[];
}

export function countryStats<T extends { country: string | null; city: string | null }>(
  friends: readonly T[],
): CountryStat[] {
  const map = new Map<string, CountryStat>();
  for (const f of friends) {
    if (!f.country) continue;
    const stat = map.get(f.country) ?? { country: f.country, count: 0, cities: [] };
    stat.count++;
    if (f.city && !stat.cities.includes(f.city)) stat.cities.push(f.city);
    map.set(f.country, stat);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));
}

// ---------------------------------------------------------------------------
// Ça fait longtemps

/** Fréquences proposées dans le formulaire (jours). */
export const CONTACT_FREQUENCIES = [
  { days: 14, label: 'toutes les 2 semaines' },
  { days: 30, label: 'tous les mois' },
  { days: 90, label: 'tous les 3 mois' },
  { days: 180, label: 'tous les 6 mois' },
  { days: 365, label: 'tous les ans' },
] as const;

export function frequencyLabel(days: number): string {
  return CONTACT_FREQUENCIES.find((f) => f.days === days)?.label ?? `tous les ${days} jours`;
}

export interface CatchUpEntry<T> {
  friend: T;
  everyDays: number;
  lastContact: LocalDate | null;
  /** Jours depuis le dernier contact (null : jamais noté). */
  daysSince: number | null;
  /** Jours de retard (> 0) ou jours restants (≤ 0). null : jamais noté. */
  overdueBy: number | null;
}

export interface CatchUp<T> {
  /** En retard (le plus en retard d'abord), puis jamais notés. */
  late: CatchUpEntry<T>[];
  /** À jour, la prochaine échéance d'abord. */
  onTrack: CatchUpEntry<T>[];
}

/** Seuls les amis avec une fréquence sont suivis. */
export function catchUp<
  T extends { lastContact: LocalDate | null; contactEveryDays: number | null },
>(friends: readonly T[], today: LocalDate): CatchUp<T> {
  const entries = friends.flatMap((friend): CatchUpEntry<T>[] => {
    if (!friend.contactEveryDays) return [];
    const daysSince = friend.lastContact ? diffDays(friend.lastContact, today) : null;
    return [
      {
        friend,
        everyDays: friend.contactEveryDays,
        lastContact: friend.lastContact,
        daysSince,
        overdueBy: daysSince === null ? null : daysSince - friend.contactEveryDays,
      },
    ];
  });
  const late = entries
    .filter((e) => e.overdueBy === null || e.overdueBy > 0)
    .sort((a, b) =>
      a.overdueBy === null || b.overdueBy === null
        ? Number(a.overdueBy === null) - Number(b.overdueBy === null)
        : b.overdueBy - a.overdueBy,
    );
  const onTrack = entries
    .filter((e) => e.overdueBy !== null && e.overdueBy <= 0)
    .sort((a, b) => b.overdueBy! - a.overdueBy!);
  return { late, onTrack };
}

/** « aujourd’hui », « hier », « il y a 12 jours », « il y a 3 mois », « il y a 2 ans ». */
export function sinceLabel(days: number): string {
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'hier';
  if (days < 60) return `il y a ${days} jours`;
  if (days < 730) return `il y a ${Math.round(days / 30.44)} mois`;
  return `il y a ${Math.floor(days / 365.25)} ans`;
}

// ---------------------------------------------------------------------------
// Déménagements

const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

/**
 * Date de déménagement saisie : « 2018 », « 3/2018 », « 03/2018 », « 2018-03 ».
 * Renvoie « YYYY » ou « YYYY-MM », null si vide, 'invalid' sinon.
 */
export function parseMoveDate(
  text: string,
  currentYear = new Date().getFullYear(),
): string | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  let year: number;
  let month: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})$/.exec(t))) year = Number(m[1]);
  else if ((m = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(t))) {
    month = Number(m[1]);
    year = Number(m[2]);
  } else if ((m = /^(\d{4})-(\d{2})$/.exec(t))) {
    year = Number(m[1]);
    month = Number(m[2]);
  } else return 'invalid';
  if (year < 1900 || year > currentYear + 1) return 'invalid';
  if (month !== null && (month < 1 || month > 12)) return 'invalid';
  return month === null ? String(year) : `${year}-${pad(month)}`;
}

/** Valeur stockée → texte du champ (« 03/2018 »). */
export function moveDateInput(value: string | null): string {
  if (!value) return '';
  const [y, m] = value.split('-');
  return m ? `${m}/${y}` : y!;
}

/** « mars 2018 », « 2018 », « date inconnue ». */
export function formatMoveDate(value: string | null): string {
  if (!value) return 'date inconnue';
  const [y, m] = value.split('-');
  return m ? `${MONTHS[Number(m) - 1]} ${y}` : y!;
}

export interface MoveLike {
  id: string;
  placeId: string;
  movedOn: string | null;
  createdAt: number;
}

/**
 * Frise chronologique : dates inconnues d'abord (« avant »), puis dans l'ordre,
 * à date égale dans l'ordre de saisie.
 */
export function sortMoves<T extends MoveLike>(moves: readonly T[]): T[] {
  return [...moves].sort(
    (a, b) =>
      Number(a.movedOn !== null) - Number(b.movedOn !== null) ||
      (a.movedOn ?? '').localeCompare(b.movedOn ?? '') ||
      a.createdAt - b.createdAt,
  );
}
