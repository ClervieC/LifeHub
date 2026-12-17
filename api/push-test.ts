/** POST /api/push-test { deviceId, token, payload } : envoie tout de suite un blob chiffré. */
import {
  authenticateDevice,
  handler,
  HttpError,
  json,
  readBody,
  sendPush,
  supabase,
  validPayload,
} from './_lib';

export const POST = handler(async (request) => {
  const body = await readBody(request);
  const deviceId = await authenticateDevice(body);
  if (!validPayload(body.payload)) throw new HttpError(400, 'Message invalide');

  const { data, error } = await supabase()
    .from('push_devices')
    .select('endpoint, p256dh, auth')
    .eq('id', deviceId)
    .single();
  if (error) throw error;

  const result = await sendPush(
    {
      endpoint: data.endpoint as string,
      keys: { p256dh: data.p256dh as string, auth: data.auth as string },
    },
    body.payload,
  );
  if (result === 'gone') {
    await supabase().from('push_devices').delete().eq('id', deviceId);
    throw new HttpError(410, 'Abonnement expiré : réactive les notifications.');
  }
  return json({ ok: true });
});
