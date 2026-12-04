import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, CheckCircle2, Clock, Flame, Moon, Plus, Sun, SunMedium, Sunset, Undo2, X, Camera, Bot, Settings as Gear, CircleAlert } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { addDays, dosesForDate, indexLogs, logKey, periodOf, streak, minutesBetween } from '../../shared/schedule';
import { FOOD_LABEL, PERIOD_LABEL, formatDateLong, formatTime, greeting } from '../lib/labels';
import { Empty, MedThumb, ProgressRing, Spinner, useToast } from '../components/ui';
import type { Medication } from '../lib/types';

const PERIOD_ICON = { morning: Sun, noon: SunMedium, evening: Sunset, night: Moon };

export function Today() {
  const { profile, avatarUrl } = useAuth();
  const { meds, logs, ready, error, now, logDose, undoDose, refresh } = useData();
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

  const take = async (med: Medication, time: string, status: 'taken' | 'skipped') => {
    try {
      await logDose(med.id, date, time, status);
      if ('vibrate' in navigator) navigator.vibrate?.(30);
      toast(status === 'taken' ? `سجّلنا ${med.name} ✓` : `تم تخطي ${med.name}`, { label: 'تراجع', run: () => undoDose(med.id, date, time) });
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
            <button className="btn btn-secondary btn-block" onClick={() => nav('/meds/new')}><Plus />أضف يدويًا</button>
            <button className="btn btn-soft btn-block" onClick={() => nav('/assistant')}><Bot />اطلب من المساعد</button>
          </div>
        </Empty>
      ) : (
        <>
          <section className="card hero row" aria-label="ملخص اليوم" style={{ gap: 18 }}>
            <ProgressRing done={takenCount} total={doses.length} />
            <div className="grow stack" style={{ gap: 6 }}>
              {doses.length === 0 ? <h2>لا توجد جرعات {day === 'today' ? 'اليوم' : 'أمس'}</h2>
                : takenCount === doses.length ? <h2>أحسنت! أخذت كل جرعات {day === 'today' ? 'اليوم' : 'أمس'} 🎉</h2>
                : next ? <><span className="small" style={{ opacity: .85 }}>الجرعة القادمة</span><h2>{next.med.name}</h2><span className="small"><Clock size={16} style={{ verticalAlign: '-3px' }} /> {formatTime(next.time)}</span></>
                : <h2>باقي {doses.length - takenCount} جرعات لم تُسجل</h2>}
              {st > 0 && <span className="badge" style={{ background: 'rgba(200,255,0,.18)', color: 'inherit', alignSelf: 'flex-start' }}><Flame aria-hidden /> {st} {st === 1 ? 'يوم' : 'أيام'} التزام متواصل</span>}
            </div>
          </section>

          <div className="chips mt" role="tablist" aria-label="اختيار اليوم">
            <button role="tab" aria-selected={day === 'today'} className={`chip${day === 'today' ? ' on' : ''}`} onClick={() => setDay('today')}>اليوم</button>
            <button role="tab" aria-selected={day === 'yesterday'} className={`chip${day === 'yesterday' ? ' on' : ''}`} onClick={() => setDay('yesterday')}>أمس</button>
          </div>

          {groups.map(({ key, items }) => {
            const PI = PERIOD_ICON[key];
            return (
              <section key={key} aria-label={PERIOD_LABEL[key]}>
                <h2 className="period"><PI aria-hidden />{PERIOD_LABEL[key]}</h2>
                {items.map(({ med, time }) => {
                  const log = idx.get(logKey(med.id, date, time));
                  const overdue = !log && (day === 'yesterday' || minutesBetween(time, now.time) > 15);
                  const pending = !!log?.id.startsWith('tmp-');
                  return (
                    <article key={med.id + time} className={`dose${log ? ` ${log.status}` : overdue ? ' overdue' : ''}`}>
                      <Link to={`/meds/${med.id}`} aria-label={`تفاصيل ${med.name}`}><MedThumb med={med} /></Link>
                      <div className="grow">
                        <div className="row" style={{ gap: 8 }}>
                          <span className="dose-time kbd-num">{formatTime(time)}</span>
                          {overdue && <span className="badge warn">متأخرة</span>}
                        </div>
                        <div className="dose-name">{med.name}{med.strength ? <span className="muted small"> {med.strength}</span> : null}</div>
                        <div className="dose-meta">{[med.dose_amount, med.with_food !== 'any' ? FOOD_LABEL[med.with_food] : ''].filter(Boolean).join(' · ') || 'جرعة واحدة'}</div>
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
                  );
                })}
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}
