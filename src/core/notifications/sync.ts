/**
 * Planification des notifications : on recalcule les rappels des prochains jours,
 * on les regroupe par créneau, on chiffre, et on REMPLACE ce qui était programmé.
 * Supprimer un événement ou un rappel = il disparaît au prochain sync (annulation).
 */
import type { Db } from '../db/client';
import { addDays, deviceTimeZone, todayIn } from '../dates/local';
import { loadReminderInputs } from '../reminders/queries';
import { buildDigests, remindersBetween, type SlotDigest } from '../reminders/schedule';
import { encryptPayload, getDeviceKey } from './deviceKey';
import { readCredentials, uploadSchedule } from './push';

/** Horizon de planification : au-delà, le prochain lancement de l'appli complétera. */
export const SCHEDULE_DAYS = 14;

/** Notifications prévues (en clair, pour l'appareil seulement). */
export async function upcomingDigests(db: Db, now: Date = new Date()): Promise<SlotDigest[]> {
  const from = todayIn(deviceTimeZone(), now);
  const inputs = await loadReminderInputs(db);
  return buildDigests(remindersBetween(inputs, from, addDays(from, SCHEDULE_DAYS - 1)));
}

/** Envoie le planning chiffré au serveur. Sans effet si les notifications sont désactivées. */
export async function syncNotifications(db: Db, now: Date = new Date()): Promise<number | null> {
  if (!readCredentials()) return null;
  const from = todayIn(deviceTimeZone(), now);
  const key = await getDeviceKey();
  const digests = await upcomingDigests(db, now);
  const encrypted = await Promise.all(
    digests.map(async (d) => ({
      day: d.day,
      slot: d.slot,
      // Le serveur refuse les blobs > 3000 caractères (limite Web Push ~4 Ko).
      payload: await encryptPayload(key, {
        title: d.title.slice(0, 100),
        body: d.body.slice(0, 800),
        url: d.url,
        tag: `${d.day}-${d.slot}`,
      }),
    })),
  );
  const { stored } = await uploadSchedule(from, encrypted);
  return stored;
}

let pending: Promise<unknown> | null = null;

/** Sync « au mieux » (après une modification, au lancement) : jamais d'erreur remontée. */
export function scheduleSync(db: Db): void {
  if (!readCredentials()) return;
  const run = () => syncNotifications(db).catch(() => null);
  pending = (pending ?? Promise.resolve()).then(run, run);
}
