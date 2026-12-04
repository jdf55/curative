import { admin, handler, HttpError } from '../_lib/core.js';
import { sendToSubs, type Sub } from '../_lib/push.js';
import { safeEqual, signQuick } from '../_lib/tokens.js';
import { escapeHtml, packDose, tg } from '../_lib/telegram.js';
import { addDays, dosesForDate, indexLogs, localParts, logKey, minutesBetween, skipBefore, type SchedLog, type SchedMed } from '../../shared/schedule.js';

const WINDOW = 4; // minutes of tolerance; the job runs every minute
const FOOD: Record<string, string> = { before: 'قبل الأكل', after: 'بعد الأكل', with: 'مع الأكل', empty: 'على معدة فارغة', any: '' };

interface Target extends SchedMed {
  user_id: string; name: string; dose_amount: string | null; with_food: string; created_at: string;
  timezone: string; followup_minutes: number; private_notifications: boolean;
}

/** Reads every page of a server-only RPC (PostgREST caps responses at 1000 rows). */
async function allPages<T>(fn: string, args: Record<string, unknown>): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; offset < 50_000; offset += 1000) {
    const { data, error } = await admin().rpc(fn, { ...args, p_offset: offset, p_limit: 1000 });
    if (error) throw new HttpError(500, `rpc_${fn}`);
    out.push(...((data || []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export default handler(async (req) => {
  const secret = process.env.CRON_SECRET || '';
  const got = String(req.headers['x-cron-secret'] || (req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!secret || !got || !safeEqual(got, secret)) throw new HttpError(401, 'unauthorized');

  const db = admin();
  const [subs, tgLinks] = await Promise.all([
    allPages<Sub & { user_id: string }>('cron_subs', {}),
    process.env.TELEGRAM_BOT_TOKEN ? allPages<{ user_id: string; chat_id: number }>('cron_telegram', {}) : Promise.resolve([]),
  ]);
  if (!subs.length && !tgLinks.length) return { users: 0, sent: 0 };
  const chatOf = new Map(tgLinks.map((l) => [l.user_id, l.chat_id]));
  const byUser = new Map<string, Sub[]>();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);

  const utcToday = new Date().toISOString().slice(0, 10);
  const [targets, logs] = await Promise.all([
    allPages<Omit<Target, 'id' | 'active'> & { med_id: string }>('cron_targets', {}),
    allPages<SchedLog>('cron_logs', { p_from: addDays(utcToday, -2), p_to: addDays(utcToday, 1) }),
  ]);
  const idx = indexLogs(logs);

  const meds: Target[] = targets.map((t) => ({ ...t, id: t.med_id, active: true, skip_before: skipBefore(t.created_at, t.timezone || 'Asia/Riyadh') }));
  const byUserMeds = new Map<string, Target[]>();
  for (const m of meds) byUserMeds.set(m.user_id, [...(byUserMeds.get(m.user_id) || []), m]);

  const jobs: Promise<number>[] = [];
  for (const [userId, userMeds] of byUserMeds) {
    const p = userMeds[0];
    const now = localParts(p.timezone || 'Asia/Riyadh');
    const yesterday = addDays(now.date, -1);
    const candidates = [
      ...dosesForDate(userMeds, now.date).map((d) => ({ ...d, date: now.date, delta: minutesBetween(d.time, now.time) })),
      ...dosesForDate(userMeds, yesterday).map((d) => ({ ...d, date: yesterday, delta: minutesBetween(d.time, now.time) + 1440 })),
    ];
    for (const c of candidates) {
      if (idx.has(logKey(c.med.id, c.date, c.time))) continue;
      const follow = p.followup_minutes || 0;
      let kind: 'due' | 'followup' | null = null;
      if (c.delta >= 0 && c.delta <= WINDOW) kind = 'due';
      else if (follow > 0 && c.delta >= follow && c.delta <= follow + WINDOW) kind = 'followup';
      if (!kind) continue;
      const k = kind;
      jobs.push((async () => {
        // dedupe: only the first insert wins, so a dose is never notified twice
        const { data: ins } = await db.from('reminder_sends')
          .upsert({ medication_id: c.med.id, scheduled_date: c.date, scheduled_time: c.time, kind: k }, { onConflict: 'medication_id,scheduled_date,scheduled_time,kind', ignoreDuplicates: true })
          .select('medication_id');
        if (!ins?.length) return 0;
        const hide = c.med.private_notifications;
        const name = hide ? 'دوائك' : c.med.name;
        const dose = hide ? '' : [c.med.dose_amount, FOOD[c.med.with_food] || ''].filter(Boolean).join(' · ');
        const quick = signQuick({ u: userId, m: c.med.id, d: c.date, t: c.time, exp: Date.now() + 2 * 3600_000 });
        const title = k === 'due' ? `حان وقت ${name} 💊` : `تذكير: لم تسجّل ${name} بعد`;
        const bodyText = [dose, `موعد الساعة ${c.time}`].filter(Boolean).join(' — ');
        let n = 0;
        const subsForUser = byUser.get(userId) || [];
        if (subsForUser.length) n += await sendToSubs(subsForUser, { title, body: bodyText, tag: `${c.med.id}|${c.date}|${c.time}`, url: '/today', quick });
        const chat = chatOf.get(userId);
        if (chat) {
          const r = await tg('sendMessage', {
            chat_id: chat, parse_mode: 'HTML',
            text: `<b>${escapeHtml(title)}</b>\n${escapeHtml(bodyText)}`,
            reply_markup: { inline_keyboard: [[
              { text: '✓ أخذته', callback_data: packDose('t', c.med.id, c.date, c.time) },
              { text: 'تخطي', callback_data: packDose('s', c.med.id, c.date, c.time) },
            ], [{ text: 'فتح دوائي', url: 'https://mydawai.vercel.app/today' }]] },
          });
          if (r.ok) n++;
          else if (r.error_code === 403) await db.from('telegram_links').delete().eq('chat_id', chat); // user blocked the bot
        }
        return n;
      })().catch((e) => { console.error('[cron] job', (e as Error).message); return 0; }));
    }
  }
  const sent = (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
  await db.from('reminder_sends').delete().lt('scheduled_date', addDays(utcToday, -3));
  return { users: new Set([...byUser.keys(), ...chatOf.keys()]).size, due: jobs.length, sent };
});
