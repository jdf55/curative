// Pure scheduling logic shared by the web app and the reminder cron. No dependencies.

export interface SchedMed {
  id: string;
  active: boolean;
  times: string[];
  days_of_week: number[] | null; // 0 = Sunday … 6 = Saturday
  start_date: string; // YYYY-MM-DD
  end_date: string | null;
  /** local "YYYY-MM-DD HH:MM" when the medication was added; earlier doses are not expected */
  skip_before?: string | null;
  /** 'interval' medicines follow the last dose actually taken, not the clock */
  schedule_type?: string | null;
}

export interface SchedLog {
  medication_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: 'taken' | 'skipped';
}

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Local date/time parts for a timezone, e.g. Asia/Riyadh. */
export function localParts(tz: string, at: Date = new Date()) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
    }).formatToParts(at);
  } catch {
    return localParts('Asia/Riyadh', at);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
    dow: wd < 0 ? 0 : wd,
  };
}

/** Day of week (0=Sun) for a YYYY-MM-DD date string, timezone-independent. */
export function dowOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function isMedOnDate(med: SchedMed, date: string): boolean {
  if (!med.active || med.schedule_type === 'interval') return false;
  if (date < med.start_date) return false;
  if (med.end_date && date > med.end_date) return false;
  if (med.days_of_week && med.days_of_week.length && !med.days_of_week.includes(dowOf(date))) return false;
  return true;
}

export function dosesForDate<M extends SchedMed>(meds: M[], date: string) {
  const out: { med: M; time: string }[] = [];
  for (const med of meds) {
    if (!isMedOnDate(med, date)) continue;
    for (const time of [...new Set(med.times)].filter((t) => TIME_RE.test(t))) {
      if (med.skip_before && `${date} ${time}` < med.skip_before) continue;
      out.push({ med, time });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

export function logKey(medId: string, date: string, time: string) {
  return `${medId}|${date}|${time}`;
}

export function indexLogs<L extends SchedLog>(logs: L[]) {
  const map = new Map<string, L>();
  for (const l of logs) map.set(logKey(l.medication_id, l.scheduled_date, l.scheduled_time), l);
  return map;
}

/** Local "YYYY-MM-DD HH:MM" of an ISO timestamp, used for skip_before. */
export function skipBefore(createdAtIso: string | null | undefined, tz: string): string | null {
  if (!createdAtIso) return null;
  const d = new Date(createdAtIso);
  if (Number.isNaN(d.getTime())) return null;
  const p = localParts(tz, d);
  return `${p.date} ${p.time}`;
}

/** Minutes between two HH:MM strings (b - a). */
export function minutesBetween(a: string, b: string) {
  const [ah, am] = a.split(':').map(Number);
  const [bh, bm] = b.split(':').map(Number);
  return bh * 60 + bm - (ah * 60 + am);
}

export interface Adherence {
  expected: number;
  taken: number;
  skipped: number;
  missed: number;
  pct: number; // 0-100, or -1 when nothing was expected
}

/**
 * Adherence across [fromDate, toDate] inclusive. Doses later than `now` on the last day are not counted.
 */
export function adherence(meds: SchedMed[], logs: SchedLog[], fromDate: string, toDate: string, nowTime: string): Adherence {
  const idx = indexLogs(logs);
  let expected = 0, taken = 0, skipped = 0;
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    for (const { med, time } of dosesForDate(meds, d)) {
      if (d === toDate && time > nowTime) continue;
      expected++;
      const l = idx.get(logKey(med.id, d, time));
      if (l?.status === 'taken') taken++;
      else if (l?.status === 'skipped') skipped++;
    }
  }
  const missed = expected - taken - skipped;
  return { expected, taken, skipped, missed, pct: expected ? Math.round((taken / expected) * 100) : -1 };
}

/** Consecutive days (ending today or yesterday) where every expected dose was taken. */
export function streak(meds: SchedMed[], logs: SchedLog[], today: string, nowTime: string): number {
  const idx = indexLogs(logs);
  let s = 0;
  for (let i = 0; i < 400; i++) {
    const d = addDays(today, -i);
    const doses = dosesForDate(meds, d).filter((x) => !(d === today && x.time > nowTime));
    if (!doses.length) {
      if (i === 0) continue;
      // a day with no scheduled doses neither breaks nor extends the streak
      if (meds.every((m) => d < m.start_date)) break;
      continue;
    }
    const allTaken = doses.every((x) => idx.get(logKey(x.med.id, d, x.time))?.status === 'taken');
    if (allTaken) s++;
    else if (i === 0) continue; // today still in progress
    else break;
  }
  return s;
}

/** Time-of-day bucket in Arabic, used for grouping. */
export function periodOf(time: string): 'morning' | 'noon' | 'evening' | 'night' {
  const h = Number(time.slice(0, 2));
  if (h < 5) return 'night';
  if (h < 11) return 'morning';
  if (h < 16) return 'noon';
  if (h < 20) return 'evening';
  return 'night';
}

/* ───────── daily routine anchors ───────── */

export type Anchor = '' | 'wake' | 'before_breakfast' | 'after_breakfast' | 'before_lunch' | 'after_lunch' | 'before_dinner' | 'after_dinner' | 'bedtime';
export const ANCHORS: Exclude<Anchor, ''>[] = ['wake', 'before_breakfast', 'after_breakfast', 'before_lunch', 'after_lunch', 'before_dinner', 'after_dinner', 'bedtime'];

export interface Routine { wake_time: string; breakfast_time: string; lunch_time: string; dinner_time: string; bed_time: string }
export const DEFAULT_ROUTINE: Routine = { wake_time: '07:00', breakfast_time: '08:00', lunch_time: '13:30', dinner_time: '20:00', bed_time: '23:00' };

function shift(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** Clock time for a routine anchor. "Before" a meal = 30 min earlier, "after" = 15 min later, bedtime = 30 min before sleep. */
export function anchorTime(anchor: Anchor, r: Partial<Routine> | null | undefined): string | null {
  const x = { ...DEFAULT_ROUTINE, ...(r || {}) };
  switch (anchor) {
    case 'wake': return x.wake_time;
    case 'before_breakfast': return shift(x.breakfast_time, -30);
    case 'after_breakfast': return shift(x.breakfast_time, 15);
    case 'before_lunch': return shift(x.lunch_time, -30);
    case 'after_lunch': return shift(x.lunch_time, 15);
    case 'before_dinner': return shift(x.dinner_time, -30);
    case 'after_dinner': return shift(x.dinner_time, 15);
    case 'bedtime': return shift(x.bed_time, -30);
    default: return null;
  }
}

/** Recompute anchored times after the routine changes. Returns null when nothing changes. */
export function reanchor(times: string[], anchors: string[] | null | undefined, r: Partial<Routine>): string[] | null {
  if (!anchors?.some(Boolean)) return null;
  const next = times.map((t, i) => (anchors[i] ? anchorTime(anchors[i] as Anchor, r) || t : t));
  return next.join() === times.join() ? null : next;
}

/** Keep times and anchors aligned, unique by time, sorted. */
export function normalizeTimes(times: string[], anchors: string[] = []): { times: string[]; anchors: string[] } {
  const seen = new Map<string, string>();
  times.forEach((t, i) => { if (TIME_RE.test(t) && !seen.has(t)) seen.set(t, anchors[i] || ''); });
  const sorted = [...seen.keys()].sort();
  return { times: sorted, anchors: sorted.map((t) => seen.get(t) || '') };
}

/* ───────── keep-apart rules ───────── */

export interface Separation { id?: string; med_a: string; med_b: string; min_minutes: number }
export interface Conflict { rule: Separation; date: string; timeA: string; timeB: string; gap: number }

/** Pairs of doses on `date` that are closer than the rule allows. */
export function separationConflicts<M extends SchedMed>(meds: M[], rules: Separation[], date: string): Conflict[] {
  const byId = new Map(meds.map((m) => [m.id, m]));
  const out: Conflict[] = [];
  for (const rule of rules) {
    const a = byId.get(rule.med_a), b = byId.get(rule.med_b);
    if (!a || !b || !isMedOnDate(a, date) || !isMedOnDate(b, date)) continue;
    for (const ta of a.times) for (const tb of b.times) {
      const gap = Math.abs(minutesBetween(ta, tb));
      if (gap < rule.min_minutes) out.push({ rule, date, timeA: ta, timeB: tb, gap });
    }
  }
  return out;
}

/** Suggest a new time for `moving` so it is at least `gap` minutes from `fixed`, keeping it on the same side. */
export function suggestSeparatedTime(moving: string, fixed: string, gap: number): string {
  const later = minutesBetween(fixed, moving) >= 0;
  const t = shift(fixed, later ? gap : -gap);
  // don't wrap across midnight: fall back to the other side
  if (later && t < fixed) return shift(fixed, -gap);
  if (!later && t > fixed) return shift(fixed, gap);
  return t;
}

/* ───────── interval schedules ("every N hours from the last dose taken") ───────── */

export interface IntervalMed {
  id: string; active: boolean; schedule_type?: string | null; interval_hours?: number | null;
  total_doses?: number | null; first_dose_at?: string | null;
}
export interface IntervalStatus {
  taken: number;
  remaining: number | null;   // null = ongoing
  done: boolean;
  started: boolean;
  lastTaken: Date | null;
  nextDue: Date | null;       // null when done, or not started and not planned
}

export function intervalStatus(med: IntervalMed, logs: { medication_id: string; status: string; logged_at?: string | null }[]): IntervalStatus {
  const taken = logs.filter((l) => l.medication_id === med.id && l.status === 'taken' && l.logged_at)
    .map((l) => new Date(l.logged_at as string)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => a.getTime() - b.getTime());
  const count = taken.length;
  const total = med.total_doses || null;
  const done = !!total && count >= total;
  const lastTaken = count ? taken[count - 1] : null;
  const hours = med.interval_hours || 24;
  let nextDue: Date | null = null;
  if (!done && med.active) {
    if (lastTaken) nextDue = new Date(lastTaken.getTime() + hours * 3600_000);
    else if (med.first_dose_at) nextDue = new Date(med.first_dose_at);
  }
  return { taken: count, remaining: total ? Math.max(0, total - count) : null, done, started: count > 0, lastTaken, nextDue };
}

/** Local date/time slot used to store an interval dose in dose_logs. */
export function slotOf(at: Date, tz: string) {
  const p = localParts(tz, at);
  return { date: p.date, time: p.time };
}
