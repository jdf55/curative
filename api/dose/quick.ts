import { admin, allowMethod, body, handler, HttpError } from '../_lib/core.js';
import { verifyQuick } from '../_lib/tokens.js';

/** Called by the service worker when the user taps "أخذته" on a notification. */
export default handler(async (req) => {
  allowMethod(req, 'POST');
  const b = body<{ token?: string }>(req);
  const p = verifyQuick(String(b.token || ''));
  if (!p) throw new HttpError(401, 'invalid_token');
  const db = admin();
  const ids = [...new Set(Array.isArray(p.ms) && p.ms.length ? p.ms : [p.m])].slice(0, 20);
  const { data: owned } = await db.from('medications').select('id').in('id', ids).eq('user_id', p.u).eq('active', true);
  if (!owned?.length) throw new HttpError(404, 'not_found');
  const at = new Date().toISOString();
  const { error } = await db.from('dose_logs').upsert(
    owned.map((m) => ({ user_id: p.u, medication_id: m.id, scheduled_date: p.d, scheduled_time: p.t, status: 'taken', logged_at: at })),
    { onConflict: 'medication_id,scheduled_date,scheduled_time', ignoreDuplicates: true },
  );
  if (error) throw new HttpError(500, 'save_failed');
  return { ok: true };
});
