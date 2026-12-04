import { admin, allowMethod, checkOrigin, handler, HttpError, requireUser } from '../_lib/core.js';
import { sendToSubs } from '../_lib/push.js';

export default handler(async (req) => {
  allowMethod(req, 'POST');
  checkOrigin(req);
  const { user } = await requireUser(req);
  const { data: subs } = await admin().from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id', user.id);
  if (!subs?.length) throw new HttpError(404, 'no_subscription');
  const n = await sendToSubs(subs, { title: 'دوائي يعمل ✓', body: 'هكذا سيصلك التذكير في موعد دوائك.', tag: 'test', url: '/today' }, 300);
  return { sent: n };
});
