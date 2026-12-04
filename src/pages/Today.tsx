import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCheck, TriangleAlert, Check, CheckCircle2, Clock, Flame, Moon, Plus, Sun, SunMedium, Sunset, Undo2, X, Camera, Bot, Settings as Gear, CircleAlert } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { addDays, dosesForDate, indexLogs, logKey, periodOf, streak, minutesBetween, separationConflicts } from '../../shared/schedule';
import { ANCHOR_LABEL, FOOD_LABEL, PERIOD_LABEL, gapLabel, countAr, formatDateLong, formatTime, greeting } from '../lib/labels';
import { Empty, MedThumb, ProgressRing, Spinner, useToast } from '../components/ui';
import { IntervalDoses } from '../components/IntervalDoses';
import type { Medication } from '../lib/types';

const PERIOD_ICON = { morning: Sun, noon: SunMedium, evening: Sunset, night: Moon };

export function Today() {
  const { profile, avatarUrl } = useAuth();
  const { meds, logs, ready, error, now, logDose, undoDose, refresh, logMany, separations } = useData();
  const toast = useToast();
  const nav = useNavigate();
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const date = day === 'today' ? now.date : addDays(now.date, -1);

  const active = useMemo(() => meds.filter((m) => m.active), [meds]);
  const idx = useMemo(() => indexLogs(logs), [logs]);
  const doses = useMemo(() => dosesForDate(active, date), [active, date]);
  const takenCount = doses.filter((d) => idx.get(logKey(d.med.id, date, d.time))?.status === 'taken').length;
  const st = useMemo(() => streak(active, logs, now.date, now.time), [active, logs, now]);
  const next = day === 'today' ? doses.find((d) => !idx.has(logKey(d.med.id, date, d.time)) && d.time >= now.time) : undefined;

  const groups = useMemo(() => {
    const g: Record<string, typeof doses> = {};
    for (const d of doses) (g[periodOf(d.time)] ||= []).push(d);
    return (['morning', 'noon', 'evening', 'night'] as const).filter((k) => g[k]).map((k) => ({ key: k, items: g[k] }));
  }, [doses]);

  const conflicts = useMemo(() => {
    const seen = new Set<string>();
    return separationConflicts(active, separations, date).filter((c) => { const k = c.rule.med_a + c.rule.med_b; if (seen.has(k)) return false; seen.add(k); return true; });
  }, [active, separations, date]);
  const nameOf = (id: string) => meds.find((m) => m.id === id)?.name || '';

  const takeAll = async (time: string, list: Medication[]) => {
    try {
      await logMany(list.map((m) => ({ medId: m.id, date, time })), 'taken');
      if ('vibrate' in navigator) navigator.vibrate?.(30);
      toast(`سجّلنا ${countAr(list.length, 'دواء', 'دواءين', 'أدوية', 'دواءً')} ✓`, { label: 'تراجع', run: () => list.forEach((m) => undoDose(m.id, date, time)) });
    } catch { toast('تعذّر الحفظ. تأكد من الاتصال.'); }
  };

  const take = async (med: Medication, time: string, status: 'taken' | 'skipped') => {
    try {
      await logDose(med.id, date, time, status);
      if ('vibrate' in navigator) navigator.vibrate?.(30);
      toast(status === 'taken' ? `سجّلنا جرعة ${med.name} ✓` : `سجّلنا تخطي جرعة ${med.name}`, { label: 'تراجع', run: () => undoDose(med.id, date, time) });
    } catch { toast('تعذر الحفظ. تأكد من الاتصال.'); }
  };

  const first = (profile?.display_name || '').split(' ')[0];

  return (
    <main className="page">
      <header className="topbar">
        <div className="title">
          <span className="eyebrow">{formatDateLong(now.date)}</span>
          <h1>{greeting(Number(now.time.slice(0, 2)))}{first ? `، ${first}` : ''}</h1>
        </div>
        <Link to="/settings" className="icon-btn" aria-label="الإعدادات" style={{ padding: 0, overflow: 'hidden' }}>
          {avatarUrl ? <img src={avatarUrl} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Gear />}
        </Link>
      </header>

      {!ready ? (
        <div className="stack"><div className="skeleton" style={{ height: 150 }} /><div className="skeleton" style={{ height: 120 }} /><div className="skeleton" style={{ height: 120 }} /></div>
      ) : error ? (
        <div className="notice danger"><CircleAlert aria-hidden /><div className="grow"><p>تعذر تحميل بياناتك. تأكد من الاتصال بالإنترنت.</p><button className="btn btn-sm btn-secondary mt" onClick={refresh}>إعادة المحاولة</button></div></div>
      ) : active.length === 0 ? (
        <Empty icon={<Plus />} title="ابدأ بإضافة أول دواء" text="صوّر علبة الدواء أو الوصفة، أو أضفه يدويًا، أو اطلب من المساعد.">
          <div className="stack">
            <button className="btn btn-primary btn-block" onClick={() => nav('/meds/new?scan=1')}><Camera />صوّر العلبة أو الوصفة</button>
            <button className="btn btn-secondary btn-block" onClick={() => nav('/meds/new?manual=1')}><Plus />أضف يدويًا</button>
            <button className="btn btn-soft btn-block" onClick={() => nav('/assistant')}><Bot />اطلب من المساعد</button>
          </div>
        </Empty>
      ) : (
        <>
          <section className="card hero row" aria-label="ملخص اليوم" style={{ gap: 18 }}>
            <ProgressRing done={takenCount} total={doses.length} />
            <div className="grow stack" style={{ gap: 6 }}>
              {doses.length === 0 ? <h2>{active.some((m) => m.schedule_type === 'interval') ? 'أدويتك بفاصل ساعات في الأسفل' : `لا توجد جرعات ${day === 'today' ? 'اليوم' : 'أمس'}`}</h2>
                : takenCount === doses.length ? <h2>أحسنت، أخذت كل جرعات {day === 'today' ? 'اليوم' : 'أمس'} 🎉</h2>
                : next ? <><span className="small" style={{ opacity: .85 }}>الجرعة القادمة</span><h2>{next.med.name}</h2><span className="small"><Clock size={16} style={{ verticalAlign: '-3px' }} /> {formatTime(next.time)}</span></>
                : <h2>باقي {countAr(doses.length - takenCount, 'جرعة', 'جرعتان', 'جرعات', 'جرعة')} لم تُسجَّل</h2>}
              {st > 0 && <span className="badge" style={{ background: 'rgba(200,255,0,.18)', color: 'inherit', alignSelf: 'flex-start' }}><Flame aria-hidden /> التزام متواصل: {countAr(st, 'يوم', 'يومان', 'أيام', 'يومًا')}</span>}
            </div>
          </section>

          {conflicts.map((c) => (
            <Link key={c.rule.med_a + c.rule.med_b} to={`/meds/${c.rule.med_a}`} className="notice warn mt" style={{ textDecoration: 'none' }}>
              <TriangleAlert aria-hidden />
              <p><b>{nameOf(c.rule.med_a)}</b> و<b>{nameOf(c.rule.med_b)}</b> يحتاجان {gapLabel(c.rule.min_minutes)} بينهما، {c.gap === 0 ? `وموعداهما الآن في نفس الوقت (${formatTime(c.timeA)})` : `وموعداهما الآن متقاربان (${formatTime(c.timeA)} و${formatTime(c.timeB)})`}. اضغط لتعديل الموعد.</p>
            </Link>
          ))}
          <div className="chips mt" role="group" aria-label="اختيار اليوم">
            <button aria-pressed={day === 'today'} className="chip" onClick={() => setDay('today')}>اليوم</button>
            <button aria-pressed={day === 'yesterday'} className="chip" onClick={() => setDay('yesterday')}>أمس</button>
          </div>

          {groups.map(({ key, items }) => {
            const PI = PERIOD_ICON[key];
            return (
              <section key={key} aria-label={PERIOD_LABEL[key]}>
                <h2 className="period"><PI aria-hidden />{PERIOD_LABEL[key]}</h2>
                {items.map(({ med, time }, ii) => {
                  const firstAtTime = ii === 0 || items[ii - 1].time !== time;
                  const pendingAtTime = firstAtTime ? items.filter((x) => x.time === time && !idx.has(logKey(x.med.id, date, x.time))).map((x) => x.med) : [];
                  const anchor = med.time_anchors?.[med.times.indexOf(time)] || '';
                  const log = idx.get(logKey(med.id, date, time));
                  const overdue = !log && (day === 'yesterday' || minutesBetween(time, now.time) > 15);
                  const pending = !!log?.id.startsWith('tmp-');
                  return (
                    <div key={med.id + time} style={{ marginTop: firstAtTime && ii > 0 ? 14 : undefined }}>
                    {pendingAtTime.length >= 2 && (
                      <div className="row-between card tint" style={{ padding: '10px 14px', marginBottom: 10 }}>
                        <span className="small" style={{ fontWeight: 600 }}>{countAr(pendingAtTime.length, 'دواء', 'دواءان', 'أدوية', 'دواءً')} الساعة {formatTime(time)}</span>
                        <button className="btn btn-primary btn-sm" onClick={() => takeAll(time, pendingAtTime)}><CheckCheck />أخذتها كلها</button>
                      </div>
                    )}
                    <article className={`dose${log ? ` ${log.status}` : overdue ? ' overdue' : ''}`}>
                      <Link to={`/meds/${med.id}`} aria-label={`تفاصيل ${med.name}`}><MedThumb med={med} /></Link>
                      <div className="grow">
                        <div className="row" style={{ gap: 8 }}>
                          <span className="dose-time">{formatTime(time)}</span>
                          {overdue && <span className="badge warn">متأخرة</span>}
                        </div>
                        <div className="dose-name">{med.name}{med.strength ? <span className="muted small"> {med.strength}</span> : null}</div>
                        <div className="dose-meta">{[anchor ? ANCHOR_LABEL[anchor] : '', med.dose_amount, med.with_food !== 'any' && !anchor.includes('_') ? FOOD_LABEL[med.with_food] : ''].filter(Boolean).join(' · ') || 'جرعة واحدة'}</div>
                      </div>
                      {log ? (
                        <div className="dose-done">
                          <span className="row" style={{ gap: 6 }}>{pending ? <Spinner small /> : log.status === 'taken' ? <CheckCircle2 aria-hidden /> : <X aria-hidden />}{log.status === 'taken' ? 'أخذته' : 'تخطيت هذه الجرعة'}</span>
                          <button className="btn btn-ghost btn-sm" onClick={() => undoDose(med.id, date, time)}><Undo2 />تراجع</button>
                        </div>
                      ) : (
                        <div className="dose-actions">
                          <button className="btn btn-primary" onClick={() => take(med, time, 'taken')}><Check />أخذته</button>
                          <button className="btn btn-secondary" onClick={() => take(med, time, 'skipped')} aria-label={`تخطي جرعة ${med.name}`}>تخطي</button>
                        </div>
                      )}
                    </article>
                    </div>
                  );
                })}
              </section>
            );
          })}
          <div className="mt-lg"><IntervalDoses /></div>
        </>
      )}
    </main>
  );
}
