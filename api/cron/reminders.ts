import { admin, handler, HttpError } from '../_lib/core.js';
import { sendToSubs, type Sub } from '../_lib/push.js';
import { safeEqual, signQuick } from '../_lib/tokens.js';
import { addDays, dosesForDate, indexLogs, localParts, logKey, minutesBetween, type SchedLog } from '../../shared/schedule.js';
import type { MedRow } from '../_lib/context.js';

const WINDOW = 4; // minutes of tolerance, the job runs every minute

const FOOD: Record<string, string> = { before: 'قبل الأكل', after: 'بعد الأكل', with: 'مع الأكل', empty: 'على معدة فارغة', any: '' };

export default handler(async (req) => {
  const secret = process.env.CRON_SECRET || '';
  const got = String(req.headers['x-cron-secret'] || (req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!secret || !got || !safeEqual(got, secret)) throw new HttpError(401, 'unauthorized');

  const db = admin();
  const { data: subs } = await db.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth');
  if (!subs?.length) return { users: 0, sent: 0 };
  const byUser = new Map<string, Sub[]>();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);
  const userIds = [...byUser.keys()];

  const utcToday = new Date().toISOString().slice(0, 10);
  const [{ data: profiles }, { data: meds }, { data: logs }] = await Promise.all([
    db.from('profiles').select('id,timezone,followup_minutes').in('id', userIds),
    db.from('medications').select('id,user_id,name,strength,dose_amount,with_food,times,days_of_week,start_date,end_date,active').in('user_id', userIds).eq('active', true),
    db.from('dose_logs').select('medication_id,scheduled_date,scheduled_time,status').in('user_id', userIds)
      .gte('scheduled_date', addDays(utcToday, -1)).lte('scheduled_date', addDays(utcToday, 1)),
  ]);
  const idx = indexLogs((logs || []) as SchedLog[]);
  let sent = 0;

  for (const p of profiles || []) {
    const now = localParts(p.timezone || 'Asia/Riyadh');
    const userMeds = (meds || []).filter((m) => m.user_id === p.id) as (MedRow & { user_id: string })[];
    // include yesterday so doses near midnight still get their follow-up
    const candidates = [
      ...dosesForDate(userMeds, now.date).map((d) => ({ ...d, date: now.date, delta: minutesBetween(d.time, now.time) })),
      ...dosesForDate(userMeds, addDays(now.date, -1)).map((d) => ({ ...d, date: addDays(now.date, -1), delta: minutesBetween(d.time, now.time) + 1440 })),
    ];
    for (const c of candidates) {
      if (idx.has(logKey(c.med.id, c.date, c.time))) continue;
      const follow = p.followup_minutes || 0;
      let kind: 'due' | 'followup' | null = null;
      if (c.delta >= 0 && c.delta <= WINDOW) kind = 'due';
      else if (follow > 0 && c.delta >= follow && c.delta <= follow + WINDOW) kind = 'followup';
      if (!kind) continue;
      // dedupe: only the first insert wins
      const { data: ins } = await db.from('reminder_sends')
        .upsert({ medication_id: c.med.id, scheduled_date: c.date, scheduled_time: c.time, kind }, { onConflict: 'medication_id,scheduled_date,scheduled_time,kind', ignoreDuplicates: true })
        .select('medication_id');
      if (!ins?.length) continue;
      const dose = [c.med.dose_amount, FOOD[c.med.with_food] || ''].filter(Boolean).join(' · ');
      const quick = signQuick({ u: p.id, m: c.med.id, d: c.date, t: c.time, exp: Date.now() + 18 * 3600_000 });
      sent += await sendToSubs(byUser.get(p.id) || [], {
        title: kind === 'due' ? `حان وقت ${c.med.name} 💊` : `تذكير: لم تسجّل ${c.med.name} بعد`,
        body: [dose, `موعد الساعة ${c.time}`].filter(Boolean).join(' — '),
        tag: `${c.med.id}|${c.date}|${c.time}`,
        url: '/today',
        quick,
      });
    }
  }
  // housekeeping: keep the dedupe table small
  await db.from('reminder_sends').delete().lt('scheduled_date', addDays(utcToday, -3));
  return { users: userIds.length, sent };
});
