import { admin, handler, HttpError } from '../_lib/core.js';
import { safeEqual } from '../_lib/tokens.js';
import { escapeHtml, tg, unpackAll, unpackDose } from '../_lib/telegram.js';
import { dosesForDate, skipBefore, type SchedMed } from '../../shared/schedule.js';

interface Update {
  message?: { chat: { id: number; type: string }; from?: { username?: string }; text?: string };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number }; message_id: number; text?: string } };
}

const HELP = 'أهلًا بك في بوت <b>دوائي</b> 💊\nهنا تصلك تذكيرات مواعيد أدويتك، وتسجّل «أخذته» بضغطة.\n\nلربط حسابك افتح دوائي ← الإعدادات ← «اربط تيليجرام».\nلإيقاف التذكيرات هنا أرسل /stop';

/** Telegram → us. Authenticated by the secret token set with setWebhook. */
export default handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  const got = String(req.headers['x-telegram-bot-api-secret-token'] || '');
  if (!secret || !got || !safeEqual(got, secret)) throw new HttpError(401, 'unauthorized');
  const u = (req.body || {}) as Update;
  const db = admin();

  // ── buttons on a reminder: log the dose
  if (u.callback_query) {
    const cq = u.callback_query;
    const chatId = cq.message?.chat.id;
    const d = unpackDose(cq.data || '');
    const all = unpackAll(cq.data || '');
    const { data: link } = chatId ? await db.from('telegram_links').select('user_id').eq('chat_id', chatId).maybeSingle() : { data: null };
    if (all && link) {
      // every medicine of this user scheduled at that moment
      const [{ data: prof }, { data: meds }] = await Promise.all([
        db.from('profiles').select('timezone').eq('id', link.user_id).maybeSingle(),
        db.from('medications').select('id,active,times,days_of_week,start_date,end_date,created_at').eq('user_id', link.user_id).eq('active', true),
      ]);
      const tz = prof?.timezone || 'Asia/Riyadh';
      const due = dosesForDate(((meds || []) as (SchedMed & { created_at: string })[]).map((m) => ({ ...m, skip_before: skipBefore(m.created_at, tz) })), all.date).filter((x) => x.time === all.time);
      if (due.length) {
        const at = new Date().toISOString();
        await db.from('dose_logs').upsert(due.map((x) => ({ user_id: link.user_id, medication_id: x.med.id, scheduled_date: all.date, scheduled_time: all.time, status: 'taken', logged_at: at })), { onConflict: 'medication_id,scheduled_date,scheduled_time' });
      }
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: due.length ? `سجّلنا ${due.length} جرعات ✓` : 'لا توجد جرعات لهذا الموعد.' });
      if (cq.message && due.length) {
        await tg('editMessageText', { chat_id: cq.message.chat.id, message_id: cq.message.message_id, parse_mode: 'HTML', text: `${escapeHtml(cq.message.text || '')}\n\n✅ <b>أخذتها كلها</b>` });
      }
      return { ok: true };
    }
    if (!d || !link) {
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'هذا الزر غير صالح أو الحساب غير مربوط.', show_alert: true });
      return { ok: true };
    }
    const { data: med } = await db.from('medications').select('id,name').eq('id', d.medId).eq('user_id', link.user_id).maybeSingle();
    if (!med) {
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'لم نجد هذا الدواء.', show_alert: true });
      return { ok: true };
    }
    const { error } = await db.from('dose_logs').upsert(
      { user_id: link.user_id, medication_id: med.id, scheduled_date: d.date, scheduled_time: d.time, status: d.status, logged_at: new Date().toISOString() },
      { onConflict: 'medication_id,scheduled_date,scheduled_time' },
    );
    if (error) {
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'تعذّر التسجيل، حاول من التطبيق.', show_alert: true });
      return { ok: true };
    }
    await tg('answerCallbackQuery', { callback_query_id: cq.id, text: d.status === 'taken' ? 'سجّلنا الجرعة ✓' : 'تم تخطي الجرعة' });
    if (cq.message) {
      await tg('editMessageText', {
        chat_id: cq.message.chat.id, message_id: cq.message.message_id, parse_mode: 'HTML',
        text: `${escapeHtml(cq.message.text || '')}\n\n${d.status === 'taken' ? '✅ <b>أخذته</b>' : '⏭️ <b>تخطيت هذه الجرعة</b>'}`,
      });
    }
    return { ok: true };
  }

  // ── text messages
  const msg = u.message;
  if (!msg || msg.chat.type !== 'private') return { ok: true };
  const text = (msg.text || '').trim();
  const chatId = msg.chat.id;

  if (text.startsWith('/start')) {
    const code = text.split(/\s+/)[1] || '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
      await tg('sendMessage', { chat_id: chatId, text: HELP, parse_mode: 'HTML' });
      return { ok: true };
    }
    const { data: row } = await db.from('telegram_link_codes').select('user_id,expires_at').eq('code', code).maybeSingle();
    await db.from('telegram_link_codes').delete().eq('code', code);
    if (!row || Date.parse(row.expires_at) < Date.now()) {
      await tg('sendMessage', { chat_id: chatId, text: 'رابط الربط منتهي أو غير صحيح. افتح دوائي ← الإعدادات واضغط «اربط تيليجرام» مرة أخرى.' });
      return { ok: true };
    }
    // a chat belongs to one account; re-linking moves it
    await db.from('telegram_links').delete().or(`chat_id.eq.${chatId},user_id.eq.${row.user_id}`);
    const { error } = await db.from('telegram_links').insert({ user_id: row.user_id, chat_id: chatId, username: (msg.from?.username || '').slice(0, 64) || null });
    if (error) {
      await tg('sendMessage', { chat_id: chatId, text: 'تعذّر الربط، حاول مرة أخرى.' });
      return { ok: true };
    }
    await tg('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '✅ <b>تم ربط حسابك في دوائي.</b>\nستصلك هنا تذكيرات مواعيد أدويتك، ومعها زر «أخذته» لتسجيل الجرعة مباشرة.\n\nلإيقاف التذكيرات هنا أرسل /stop' });
    return { ok: true };
  }

  if (text === '/stop') {
    const { count } = await db.from('telegram_links').delete({ count: 'exact' }).eq('chat_id', chatId);
    await tg('sendMessage', { chat_id: chatId, text: count ? 'أوقفنا تذكيرات دوائي هنا. تقدر تربط مرة أخرى من إعدادات التطبيق.' : 'هذه المحادثة غير مربوطة بأي حساب.' });
    return { ok: true };
  }

  await tg('sendMessage', { chat_id: chatId, text: HELP, parse_mode: 'HTML' });
  return { ok: true };
});
