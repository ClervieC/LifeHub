/**
 * POST /api/push-schedule { deviceId, token, from, digests: [{ day, slot, payload }] }
 *
 * Remplace TOUS les créneaux de l'appareil à partir du jour `from` (inclus) par
 * ceux envoyés : c'est ainsi qu'on annule ou modifie un rappel (idempotent).
 * Un créneau déjà envoyé aujourd'hui n'est pas renvoyé.
 */
import {
  authenticateDevice,
  DAY,
  handler,
  HttpError,
  json,
  MAX_DIGESTS,
  readBody,
  SLOTS,
  type Slot,
  supabase,
  validPayload,
} from './_lib';

interface Digest {
  day: string;
  slot: Slot;
  payload: string;
}

export function parseDigests(value: unknown): Digest[] {
  if (!Array.isArray(value) || value.length > MAX_DIGESTS) {
    throw new HttpError(400, 'Liste de créneaux invalide');
  }
  const seen = new Set<string>();
  return value.map((item: Partial<Digest>) => {
    if (
      typeof item?.day !== 'string' ||
      !DAY.test(item.day) ||
      !SLOTS.includes(item.slot as Slot) ||
      !validPayload(item.payload)
    ) {
      throw new HttpError(400, 'Créneau invalide');
    }
    const key = `${item.day}/${item.slot}`;
    if (seen.has(key)) throw new HttpError(400, 'Créneau en double');
    seen.add(key);
    return { day: item.day, slot: item.slot as Slot, payload: item.payload };
  });
}

export const POST = handler(async (request) => {
  const body = await readBody(request);
  const deviceId = await authenticateDevice(body);
  if (typeof body.from !== 'string' || !DAY.test(body.from)) {
    throw new HttpError(400, 'Jour de départ invalide');
  }
  const digests = parseDigests(body.digests);
  if (digests.some((d) => d.day < (body.from as string))) {
    throw new HttpError(400, 'Créneau antérieur au jour de départ');
  }

  const db = supabase();
  // Créneaux déjà partis : on ne les réécrit pas (sinon ils repartiraient).
  const sent = await db
    .from('push_digests')
    .select('day, slot')
    .eq('device_id', deviceId)
    .gte('day', body.from)
    .not('sent_at', 'is', null);
  if (sent.error) throw sent.error;
  const alreadySent = new Set(sent.data.map((d) => `${d.day}/${d.slot}`));

  const removed = await db
    .from('push_digests')
    .delete()
    .eq('device_id', deviceId)
    .gte('day', body.from)
    .is('sent_at', null);
  if (removed.error) throw removed.error;

  const rows = digests
    .filter((d) => !alreadySent.has(`${d.day}/${d.slot}`))
    .map((d) => ({ device_id: deviceId, day: d.day, slot: d.slot, payload: d.payload }));
  if (rows.length > 0) {
    const inserted = await db.from('push_digests').insert(rows);
    if (inserted.error) throw inserted.error;
  }
  return json({ stored: rows.length });
});
