import { admin, allowMethod, body, handler, HttpError } from '../_lib/core.js';
import { verifyQuick } from '../_lib/tokens.js';

/** Called by the service worker when the user taps "أخذته" on a notification. */
export default handler(async (req) => {
  allowMethod(req, 'POST');
  const b = body<{ token?: string }>(req);
  const p = verifyQuick(String(b.token || ''));
  if (!p) throw new HttpError(401, 'invalid_token');
  const db = admin();
  const { data: med } = await db.from('medications').select('id').eq('id', p.m).eq('user_id', p.u).eq('active', true).maybeSingle();
  if (!med) throw new HttpError(404, 'not_found');
  const { error } = await db.from('dose_logs').upsert(
    { user_id: p.u, medication_id: p.m, scheduled_date: p.d, scheduled_time: p.t, status: 'taken', logged_at: new Date().toISOString() },
    { onConflict: 'medication_id,scheduled_date,scheduled_time', ignoreDuplicates: true },
  );
  if (error) throw new HttpError(500, 'save_failed');
  return { ok: true };
});
