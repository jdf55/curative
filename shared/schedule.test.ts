import { describe, expect, it } from 'vitest';
import { addDays, adherence, dosesForDate, dowOf, isMedOnDate, localParts, minutesBetween, streak, type SchedMed, type SchedLog } from './schedule';

const med = (p: Partial<SchedMed> = {}): SchedMed => ({ id: 'm1', active: true, times: ['09:00', '21:00'], days_of_week: null, start_date: '2026-12-01', end_date: null, ...p });
const log = (d: string, t: string, status: 'taken' | 'skipped' = 'taken', id = 'm1'): SchedLog => ({ medication_id: id, scheduled_date: d, scheduled_time: t, status });

describe('dates', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('computes day of week', () => {
    expect(dowOf('2026-12-04')).toBe(5); // Friday
  });
  it('local parts respect timezone', () => {
    const at = new Date('2026-12-04T22:30:00Z');
    expect(localParts('Asia/Riyadh', at)).toEqual({ date: '2026-12-05', time: '01:30', dow: 6 });
    expect(localParts('Invalid/Zone', at).date).toBe('2026-12-05'); // falls back to Riyadh
  });
  it('minutes between', () => { expect(minutesBetween('09:00', '09:45')).toBe(45); });
});

describe('schedule', () => {
  it('respects start, end, pause and weekdays', () => {
    expect(isMedOnDate(med(), '2026-11-30')).toBe(false);
    expect(isMedOnDate(med({ end_date: '2026-12-03' }), '2026-12-04')).toBe(false);
    expect(isMedOnDate(med({ active: false }), '2026-12-04')).toBe(false);
    expect(isMedOnDate(med({ days_of_week: [5] }), '2026-12-04')).toBe(true);
    expect(isMedOnDate(med({ days_of_week: [1] }), '2026-12-04')).toBe(false);
  });
  it('lists doses sorted and de-duplicated, ignoring bad times', () => {
    const d = dosesForDate([med({ times: ['21:00', '09:00', '09:00', '25:00'] })], '2026-12-04');
    expect(d.map((x) => x.time)).toEqual(['09:00', '21:00']);
  });
});

describe('adherence', () => {
  it('ignores future doses today', () => {
    const a = adherence([med()], [log('2026-12-04', '09:00')], '2026-12-04', '2026-12-04', '12:00');
    expect(a).toMatchObject({ expected: 1, taken: 1, pct: 100 });
  });
  it('counts skipped and missed', () => {
    const a = adherence([med()], [log('2026-12-03', '09:00'), log('2026-12-03', '21:00', 'skipped')], '2026-12-03', '2026-12-04', '23:00');
    expect(a).toMatchObject({ expected: 4, taken: 1, skipped: 1, missed: 2, pct: 25 });
  });
  it('returns -1 when nothing is expected', () => {
    expect(adherence([], [], '2026-12-01', '2026-12-04', '12:00').pct).toBe(-1);
  });
});

describe('streak', () => {
  it('counts full days and keeps today in progress', () => {
    const logs = ['2026-12-02', '2026-12-03'].flatMap((d) => [log(d, '09:00'), log(d, '21:00')]);
    expect(streak([med()], logs, '2026-12-04', '10:00')).toBe(2);
    expect(streak([med()], [...logs, log('2026-12-04', '09:00')], '2026-12-04', '10:00')).toBe(3);
  });
  it('breaks on a missed day', () => {
    const logs = [log('2026-12-03', '09:00'), log('2026-12-03', '21:00'), log('2026-12-01', '09:00'), log('2026-12-01', '21:00')];
    expect(streak([med()], logs, '2026-12-04', '08:00')).toBe(1);
  });
});

import { anchorTime, normalizeTimes, reanchor, separationConflicts, suggestSeparatedTime } from './schedule';

describe('routine anchors', () => {
  it('computes anchor times from the routine', () => {
    const r = { wake_time: '06:30', breakfast_time: '07:30', lunch_time: '13:00', dinner_time: '19:30', bed_time: '22:30' };
    expect(anchorTime('before_breakfast', r)).toBe('07:00');
    expect(anchorTime('after_dinner', r)).toBe('19:45');
    expect(anchorTime('bedtime', r)).toBe('22:00');
    expect(anchorTime('bedtime', { bed_time: '00:15' })).toBe('23:45');
  });
  it('re-anchors only tied times', () => {
    expect(reanchor(['07:30', '12:00'], ['before_breakfast', ''], { breakfast_time: '09:00' })).toEqual(['08:30', '12:00']);
    expect(reanchor(['12:00'], [''], { breakfast_time: '09:00' })).toBeNull();
  });
  it('keeps anchors aligned when sorting and de-duplicating', () => {
    expect(normalizeTimes(['22:30', '07:00', '07:00'], ['bedtime', 'before_breakfast', ''])).toEqual({ times: ['07:00', '22:30'], anchors: ['before_breakfast', 'bedtime'] });
  });
});

describe('separation rules', () => {
  const iron = { id: 'iron', active: true, times: ['09:00'], days_of_week: null, start_date: '2026-12-01', end_date: null };
  const calcium = { id: 'ca', active: true, times: ['10:00', '21:00'], days_of_week: null, start_date: '2026-12-01', end_date: null };
  it('finds doses that are too close', () => {
    const c = separationConflicts([iron, calcium], [{ med_a: 'iron', med_b: 'ca', min_minutes: 120 }], '2026-12-04');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ timeA: '09:00', timeB: '10:00', gap: 60 });
  });
  it('suggests a time on the same side without crossing midnight', () => {
    expect(suggestSeparatedTime('10:00', '09:00', 120)).toBe('11:00');
    expect(suggestSeparatedTime('08:30', '09:00', 120)).toBe('07:00');
    expect(suggestSeparatedTime('23:30', '23:00', 120)).toBe('21:00');
  });
});

import { intervalStatus } from './schedule';

describe('interval schedules', () => {
  const med = { id: 'az', active: true, schedule_type: 'interval', interval_hours: 24, total_doses: 4, first_dose_at: null };
  it('waits for the first dose when not planned', () => {
    expect(intervalStatus(med, [])).toMatchObject({ taken: 0, remaining: 4, started: false, nextDue: null });
  });
  it('schedules the next dose from the time actually taken', () => {
    const s = intervalStatus(med, [{ medication_id: 'az', status: 'taken', logged_at: '2026-12-04T18:40:00Z' }]);
    expect(s.nextDue?.toISOString()).toBe('2026-12-05T18:40:00.000Z');
    expect(s.remaining).toBe(3);
  });
  it('follows a late dose and stops when finished', () => {
    const logs = ['2026-12-01T18:00:00Z', '2026-12-02T18:00:00Z', '2026-12-03T21:30:00Z'].map((t) => ({ medication_id: 'az', status: 'taken', logged_at: t }));
    expect(intervalStatus(med, logs).nextDue?.toISOString()).toBe('2026-12-04T21:30:00.000Z');
    const all = [...logs, { medication_id: 'az', status: 'taken', logged_at: '2026-12-04T21:35:00Z' }];
    expect(intervalStatus(med, all)).toMatchObject({ done: true, remaining: 0, nextDue: null });
  });
  it('uses a planned first dose time', () => {
    expect(intervalStatus({ ...med, first_dose_at: '2026-12-05T06:00:00Z' }, []).nextDue?.toISOString()).toBe('2026-12-05T06:00:00.000Z');
  });
});
