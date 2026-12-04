import { randomBytes } from 'node:crypto';
import { admin, allowMethod, body, checkOrigin, handler, HttpError, requireUser } from '../_lib/core.js';
import { BOT_USERNAME, tg } from '../_lib/telegram.js';

/** POST {action:'start'} → one-time deep link; POST {action:'unlink'} → remove link. */
export default handler(async (req) => {
  allowMethod(req, 'POST');
  checkOrigin(req);
  const { user } = await requireUser(req);
  const b = body<{ action?: string }>(req);
  const db = admin();
  if (!process.env.TELEGRAM_BOT_TOKEN || !BOT_USERNAME) throw new HttpError(503, 'telegram_not_configured');

  if (b.action === 'unlink') {
    const { data: link } = await db.from('telegram_links').select('chat_id').eq('user_id', user.id).maybeSingle();
    await db.from('telegram_links').delete().eq('user_id', user.id);
    if (link) await tg('sendMessage', { chat_id: link.chat_id, text: 'تم إلغاء ربط دوائي بهذا الحساب. لن تصلك تذكيرات هنا بعد الآن.' });
    return { ok: true };
  }

  // one active code per user, valid 15 minutes
  await db.from('telegram_link_codes').delete().eq('user_id', user.id);
  const code = randomBytes(18).toString('base64url');
  const { error } = await db.from('telegram_link_codes').insert({ code, user_id: user.id, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() });
  if (error) throw new HttpError(500, 'link_failed');
  return { url: `https://t.me/${BOT_USERNAME}?start=${code}`, bot: BOT_USERNAME };
});
