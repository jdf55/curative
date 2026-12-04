import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, adherence, dosesForDate, indexLogs, localParts, logKey, periodOf, skipBefore, streak, type SchedLog } from '../../shared/schedule.js';

export interface MedRow {
  id: string; name: string; generic_name: string | null; strength: string | null; form: string;
  dose_amount: string | null; with_food: string; times: string[]; days_of_week: number[] | null;
  start_date: string; end_date: string | null; active: boolean; notes: string | null;
  created_at?: string; skip_before?: string | null;
}

/** Loads the signed-in user's data through RLS (client acts as the user). */
export async function loadUserContext(db: SupabaseClient, days = 28) {
  const { data: profile } = await db.from('profiles').select('display_name, timezone, wake_time, breakfast_time, lunch_time, dinner_time, bed_time').single();
  const tz = profile?.timezone || 'Asia/Riyadh';
  const now = localParts(tz);
  const from = addDays(now.date, -(days - 1));
  const [{ data: meds }, { data: logs }] = await Promise.all([
    db.from('medications').select('id,name,generic_name,strength,form,dose_amount,with_food,times,days_of_week,start_date,end_date,active,notes,created_at').order('created_at'),
    db.from('dose_logs').select('medication_id,scheduled_date,scheduled_time,status').gte('scheduled_date', from).lte('scheduled_date', now.date),
  ]);
  return {
    name: (profile?.display_name || '').split(' ')[0] || '',
    tz, now, from,
    routine: { wake: profile?.wake_time, breakfast: profile?.breakfast_time, lunch: profile?.lunch_time, dinner: profile?.dinner_time, sleep: profile?.bed_time },
    meds: ((meds || []) as MedRow[]).map((m) => ({ ...m, skip_before: skipBefore(m.created_at, tz) })),
    logs: (logs || []) as SchedLog[],
  };
}

export function stats(ctx: Awaited<ReturnType<typeof loadUserContext>>) {
  const { meds, logs, now, from } = ctx;
  const active = meds.filter((m) => m.active);
  const idx = indexLogs(logs);
  const overall = adherence(active, logs, from, now.date, now.time);
  const last7 = adherence(active, logs, addDays(now.date, -6), now.date, now.time);
  const byMed = active.map((m) => ({ id: m.id, name: m.name, ...adherence([m], logs, from, now.date, now.time) }));
  const byPeriod: Record<string, { expected: number; taken: number }> = {};
  const byDow: Record<number, { expected: number; taken: number }> = {};
  const missedRecent: string[] = [];
  for (let d = from; d <= now.date; d = addDays(d, 1)) {
    for (const { med, time } of dosesForDate(active, d)) {
      if (d === now.date && time > now.time) continue;
      const p = periodOf(time);
      const dow = new Date(d + 'T00:00:00Z').getUTCDay();
      byPeriod[p] ??= { expected: 0, taken: 0 };
      byDow[dow] ??= { expected: 0, taken: 0 };
      byPeriod[p].expected++; byDow[dow].expected++;
      const st = idx.get(logKey(med.id, d, time))?.status;
      if (st === 'taken') { byPeriod[p].taken++; byDow[dow].taken++; }
      else if (d >= addDays(now.date, -6) && missedRecent.length < 15) missedRecent.push(`${d} ${time} ${med.name}`);
    }
  }
  const pct = (o: { expected: number; taken: number }) => (o.expected ? Math.round((o.taken / o.expected) * 100) : -1);
  return {
    overall, last7,
    streak: streak(active, logs, now.date, now.time),
    byMed,
    byPeriod: Object.fromEntries(Object.entries(byPeriod).map(([k, v]) => [k, pct(v)])),
    byDow: Object.fromEntries(Object.entries(byDow).map(([k, v]) => [k, pct(v)])),
    missedRecent,
  };
}

export function medsForPrompt(meds: MedRow[]) {
  return meds.map((m) => ({
    id: m.id, name: m.name, generic: m.generic_name || '', strength: m.strength || '', form: m.form,
    dose: m.dose_amount || '', with_food: m.with_food, times: m.times, days_of_week: m.days_of_week,
    start: m.start_date, end: m.end_date, active: m.active,
  }));
}
