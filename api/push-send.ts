/**
 * GET /api/push-send?slot=morning|afternoon : appelé par les crons Vercel (vercel.json).
 * Envoie les créneaux du jour (fuseau LIFEHUB_TZ) pas encore partis, puis fait le ménage.
 * Protégé par CRON_SECRET (Vercel envoie « Authorization: Bearer <CRON_SECRET> »).
 */
import { addDays, todayIn } from '../src/core/dates/local';
import {
  env,
  handler,
  HttpError,
  json,
  safeEqual,
  sendPush,
  SLOTS,
  type Slot,
  supabase,
} from './_lib';

/** On garde 7 jours d'historique des créneaux envoyés, puis on supprime. */
const KEEP_DAYS = 7;

export const GET = handler(async (request) => {
  const auth = request.headers.get('authorization') ?? '';
  if (!safeEqual(auth, `Bearer ${env('CRON_SECRET')}`)) throw new HttpError(401, 'Non autorisé');

  const slot = new URL(request.url).searchParams.get('slot') as Slot;
  if (!SLOTS.includes(slot)) throw new HttpError(400, 'Créneau invalide');

  const day = todayIn(process.env.LIFEHUB_TZ || 'Europe/Bucharest');
  const db = supabase();
  const { data, error } = await db
    .from('push_digests')
    .select('device_id, payload, push_devices(endpoint, p256dh, auth)')
    .eq('day', day)
    .eq('slot', slot)
    .is('sent_at', null);
  if (error) throw error;

  let sent = 0;
  let gone = 0;
  let failed = 0;
  for (const row of data) {
    const device = row.push_devices as unknown as {
      endpoint: string;
      p256dh: string;
      auth: string;
    };
    if (!device) continue;
    try {
      const result = await sendPush(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        row.payload as string,
      );
      if (result === 'gone') {
        gone++;
        await db.from('push_devices').delete().eq('id', row.device_id);
        continue;
      }
      sent++;
      await db
        .from('push_digests')
        .update({ sent_at: new Date().toISOString() })
        .eq('device_id', row.device_id)
        .eq('day', day)
        .eq('slot', slot);
    } catch {
      failed++; // réessayé au prochain passage du même créneau s'il y en a un
    }
  }

  const cleanup = await db.from('push_digests').delete().lt('day', addDays(day, -KEEP_DAYS));
  if (cleanup.error) throw cleanup.error;

  return json({ day, slot, sent, gone, failed });
});
