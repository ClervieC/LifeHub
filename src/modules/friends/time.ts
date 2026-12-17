/** Heure locale d'un ami et décalage avec l'appareil. */
import { instantToWall, timeZoneOffset } from '../../core/dates/local';

export interface LocalClock {
  /** « 14:05 » */
  time: string;
  /** « +1 h », « −5 h 30 », ou null si même heure qu'ici. */
  difference: string | null;
  /** Jour différent d'ici : « demain » / « hier ». */
  dayShift: 'demain' | 'hier' | null;
}

export function localClock(
  timeZone: string,
  deviceZone: string,
  now: Date = new Date(),
): LocalClock {
  const there = instantToWall(now, timeZone);
  const here = instantToWall(now, deviceZone);
  const diffMinutes = Math.round(
    (timeZoneOffset(now, timeZone) - timeZoneOffset(now, deviceZone)) / 60_000,
  );
  let difference: string | null = null;
  if (diffMinutes !== 0) {
    const abs = Math.abs(diffMinutes);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    difference = `${diffMinutes > 0 ? '+' : '−'}${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`;
  }
  const dayThere = Date.UTC(there.year, there.month - 1, there.day);
  const dayHere = Date.UTC(here.year, here.month - 1, here.day);
  return {
    time: `${String(there.hour).padStart(2, '0')}:${String(there.minute).padStart(2, '0')}`,
    difference,
    dayShift: dayThere > dayHere ? 'demain' : dayThere < dayHere ? 'hier' : null,
  };
}
