import { admin, handler, HttpError } from '../_lib/core.js';
import { sendToSubs, type Sub } from '../_lib/push.js';
import { safeEqual, signQuick } from '../_lib/tokens.js';
import { escapeHtml, packAll, packDose, tg } from '../_lib/telegram.js';
import { addDays, dosesForDate, indexLogs, localParts, logKey, minutesBetween, skipBefore, type SchedLog, type SchedMed } from '../../shared/schedule.js';

const WINDOW = 4; // minutes of tolerance; the job runs every minute
const ANCHOR: Record<string, string> = { wake: 'عند الاستيقاظ', before_breakfast: 'قبل الفطور', after_breakfast: 'بعد الفطور', before_lunch: 'قبل الغداء', after_lunch: 'بعد الغداء', before_dinner: 'قبل العشاء', after_dinner: 'بعد العشاء', bedtime: 'قبل النوم' };
const FOOD: Record<string, string> = { before: 'قبل الأكل', after: 'بعد الأكل', with: 'مع الأكل', empty: 'على معدة فارغة', any: '' };

interface Target extends SchedMed {
  user_id: string; name: string; strength: string | null; time_anchors: string[]; dose_amount: string | null; with_food: string; created_at: string;
  timezone: string; followup_minutes: number; private_notifications: boolean;
  interval_hours: number | null; total_doses: number | null; first_dose_at: string | null; last_taken_at: string | null; taken_count: number;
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
    // "every N hours from the last dose taken": due = last taken + N hours (or the planned first dose)
    for (const m of userMeds) {
      if (m.schedule_type !== 'interval' || !m.interval_hours) continue;
      if (m.total_doses && m.taken_count >= m.total_doses) continue;
      const base = m.last_taken_at ? new Date(m.last_taken_at).getTime() + m.interval_hours * 3600_000 : m.first_dose_at ? new Date(m.first_dose_at).getTime() : NaN;
      if (Number.isNaN(base)) continue;
      const slot = localParts(p.timezone || 'Asia/Riyadh', new Date(base));
      candidates.push({ med: m, time: slot.time, date: slot.date, delta: Math.floor((Date.now() - base) / 60_000) });
    }
    // group doses due at the same moment into ONE reminder ("حان وقت أدويتك: A + B")
    const groups = new Map<string, { date: string; time: string; kind: 'due' | 'followup'; meds: Target[] }>();
    for (const c of candidates) {
      if (idx.has(logKey(c.med.id, c.date, c.time))) continue;
      const follow = p.followup_minutes || 0;
      let kind: 'due' | 'followup' | null = null;
      if (c.delta >= 0 && c.delta <= WINDOW) kind = 'due';
      else if (follow > 0 && c.delta >= follow && c.delta <= follow + WINDOW) kind = 'followup';
      if (!kind) continue;
      const key = `${c.date}|${c.time}|${kind}`;
      const g = groups.get(key) || { date: c.date, time: c.time, kind, meds: [] };
      g.meds.push(c.med);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      jobs.push((async () => {
        // dedupe per medicine: only the first insert wins, so a dose is never notified twice
        const { data: ins } = await db.from('reminder_sends')
          .upsert(g.meds.map((m) => ({ medication_id: m.id, scheduled_date: g.date, scheduled_time: g.time, kind: g.kind })), { onConflict: 'medication_id,scheduled_date,scheduled_time,kind', ignoreDuplicates: true })
          .select('medication_id');
        const fresh = new Set((ins || []).map((r) => r.medication_id as string));
        const list = g.meds.filter((m) => fresh.has(m.id));
        if (!list.length) return 0;
        const hide = list[0].private_notifications;
        const anchorOf = (m: Target) => m.time_anchors?.[m.times.indexOf(g.time)] || '';
        const anchor = anchorOf(list[0]) ? ANCHOR[anchorOf(list[0])] : '';
        const progress = (m: Target) => (m.schedule_type === 'interval' && m.total_doses ? `الجرعة ${Math.min(m.taken_count + 1, m.total_doses)} من ${m.total_doses}` : '');
        const line = (m: Target) => [m.name + (m.strength ? ` ${m.strength}` : ''), m.dose_amount, FOOD[m.with_food] || '', progress(m)].filter(Boolean).join(' · ');
        let title: string, bodyText: string;
        if (list.length === 1) {
          const name = hide ? 'دوائك' : list[0].name;
          title = g.kind === 'due' ? `حان وقت ${name} 💊` : `تذكير: لم تسجّل ${name} بعد`;
          bodyText = [hide ? '' : [list[0].dose_amount, FOOD[list[0].with_food] || '', progress(list[0])].filter(Boolean).join(' · '), anchor, `موعد الساعة ${g.time}`].filter(Boolean).join(' — ');
        } else {
          title = g.kind === 'due' ? `حان وقت أدويتك (${list.length}) 💊` : `تذكير: لم تسجّل ${list.length} أدوية بعد`;
          bodyText = hide ? [anchor, `موعد الساعة ${g.time}`].filter(Boolean).join(' — ') : `${list.map(line).join('\n')}\n${[anchor, `موعد الساعة ${g.time}`].filter(Boolean).join(' — ')}`;
        }
        const quick = signQuick({ u: userId, m: list[0].id, ms: list.map((m) => m.id), d: g.date, t: g.time, exp: Date.now() + 2 * 3600_000 });
        let n = 0;
        const subsForUser = byUser.get(userId) || [];
        if (subsForUser.length) n += await sendToSubs(subsForUser, { title, body: bodyText, tag: `${userId}|${g.date}|${g.time}`, url: '/today', quick, quickLabel: list.length > 1 ? '✓ أخذتها كلها' : '✓ أخذته' });
        const chat = chatOf.get(userId);
        if (chat) {
          const rows = list.length === 1
            ? [[{ text: '✓ أخذته', callback_data: packDose('t', list[0].id, g.date, g.time) }, { text: 'تخطي', callback_data: packDose('s', list[0].id, g.date, g.time) }]]
            : [[{ text: `✓ أخذتها كلها (${list.length})`, callback_data: packAll(g.date, g.time) }],
               ...list.slice(0, 6).map((m) => [{ text: `✓ ${hide ? 'دواء' : m.name.slice(0, 20)} فقط`, callback_data: packDose('t', m.id, g.date, g.time) }])];
          const r = await tg('sendMessage', {
            chat_id: chat, parse_mode: 'HTML',
            text: `<b>${escapeHtml(title)}</b>\n${escapeHtml(bodyText)}`,
            reply_markup: { inline_keyboard: [...rows, [{ text: 'فتح دوائي', url: 'https://mydawai.vercel.app/today' }]] },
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
