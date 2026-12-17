/** POST /api/push-unregister { deviceId, token } : oublie l'appareil et ses créneaux. */
import { authenticateDevice, handler, json, readBody, supabase } from './_lib';

export const POST = handler(async (request) => {
  const deviceId = await authenticateDevice(await readBody(request));
  const { error } = await supabase().from('push_devices').delete().eq('id', deviceId);
  if (error) throw error;
  return json({ ok: true });
});
