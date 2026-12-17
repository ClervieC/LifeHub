/**
 * POST /api/push-register { code, subscription } → { deviceId, token }
 * Enregistre un appareil avec le code d'inscription (LIFEHUB_ENROLL_CODE).
 * Le jeton n'est stocké que haché.
 */
import {
  env,
  handler,
  hashToken,
  HttpError,
  json,
  newToken,
  parseSubscription,
  readBody,
  safeEqual,
  supabase,
} from './_lib';

export const POST = handler(async (request) => {
  const body = await readBody(request);
  if (typeof body.code !== 'string' || !safeEqual(body.code, env('LIFEHUB_ENROLL_CODE'))) {
    throw new HttpError(403, "Code d'inscription incorrect");
  }
  const subscription = parseSubscription(body.subscription);
  const token = newToken();

  // Un même abonnement réenregistré remplace l'ancien appareil (et ses créneaux, en cascade).
  const db = supabase();
  const removed = await db.from('push_devices').delete().eq('endpoint', subscription.endpoint);
  if (removed.error) throw removed.error;

  const { data, error } = await db
    .from('push_devices')
    .insert({
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      token_hash: hashToken(token),
    })
    .select('id')
    .single();
  if (error) throw error;

  return json({ deviceId: data.id as string, token });
});
