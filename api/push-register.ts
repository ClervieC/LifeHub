/**
 * POST /api/push-register { subscription } → { deviceId, token }
 * En-tête « Authorization: Bearer <jeton Supabase> » : l'appareil est rattaché au compte.
 * Le jeton d'appareil renvoyé sert aux appels suivants ; il n'est stocké que haché.
 */
import {
  authenticateUser,
  handler,
  hashToken,
  json,
  newToken,
  parseSubscription,
  readBody,
  supabase,
} from './_lib';

export const POST = handler(async (request) => {
  const userId = await authenticateUser(request);
  const body = await readBody(request);
  const subscription = parseSubscription(body.subscription);
  const token = newToken();

  // Un même abonnement réenregistré remplace l'ancien appareil (et ses créneaux, en cascade),
  // y compris s'il appartenait à un autre compte sur ce même navigateur.
  const db = supabase();
  const removed = await db.from('push_devices').delete().eq('endpoint', subscription.endpoint);
  if (removed.error) throw removed.error;

  const { data, error } = await db
    .from('push_devices')
    .insert({
      user_id: userId,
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
