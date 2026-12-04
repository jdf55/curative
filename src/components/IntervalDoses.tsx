import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock, History, Repeat, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { intervalStatus, slotOf } from '../../shared/schedule';
import { countAr, intervalLabel, relativeDue } from '../lib/labels';
import type { Medication } from '../lib/types';
import { MedThumb, Sheet, Spinner, useToast } from './ui';

/** "Every N hours from the last dose" medicines: start button, next due time, remaining doses. */
export function IntervalDoses() {
  const { profile } = useAuth();
  const { meds, logs, now, logDose, undoDose } = useData();
  const toast = useToast();
  const tz = profile?.timezone || 'Asia/Riyadh';
  const [earlier, setEarlier] = useState<Medication | null>(null);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => meds.filter((m) => m.active && m.schedule_type === 'interval')
    .map((m) => ({ med: m, st: intervalStatus(m, logs) })), [meds, logs]);
  if (!list.length) return null;
  const nowMs = Date.now();

  const take = async (med: Medication, at: Date, dueAt: Date | null) => {
    // store the dose in its due slot (or "now" for the first one); the next dose is computed from the real time taken
    const slot = slotOf(dueAt && Math.abs(dueAt.getTime() - at.getTime()) < 12 * 3600_000 ? dueAt : at, tz);
    try {
      await logDose(med.id, slot.date, slot.time, 'taken', at.toISOString());
      const next = new Date(at.getTime() + (med.interval_hours || 24) * 3600_000);
      const n = slotOf(next, tz);
      const st = intervalStatus(med, [...logs, { medication_id: med.id, status: 'taken', logged_at: at.toISOString() }]);
      toast(st.done ? `سجّلنا آخر جرعة من ${med.name} ✓ اكتمل العلاج` : `سجّلنا ${med.name} ✓ الجرعة القادمة ${relativeDue(n.date, n.time, now.date)}`,
        { label: 'تراجع', run: () => undoDose(med.id, slot.date, slot.time) });
    } catch { toast('تعذّر الحفظ. تأكد من الاتصال.'); }
  };

  const saveEarlier = async () => {
    if (!earlier || !when) return;
    const at = new Date(when);
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60_000) { toast('اختر وقتًا صحيحًا في الماضي'); return; }
    setBusy(true);
    await take(earlier, at, null);
    setBusy(false); setEarlier(null);
  };

  return (
    <section aria-label="أدوية بفاصل ساعات">
      <h2 className="period"><Repeat aria-hidden />حسب آخر جرعة</h2>
      {list.map(({ med, st }) => {
        const due = st.nextDue;
        const slot = due ? slotOf(due, tz) : null;
        const isDue = !!due && due.getTime() - nowMs <= 15 * 60_000;
        const late = !!due && nowMs - due.getTime() > 15 * 60_000;
        const progress = med.total_doses ? `الجرعة ${Math.min(st.taken + 1, med.total_doses)} من ${med.total_doses}` : '';
        return (
          <article key={med.id} className={`dose${late ? ' overdue' : st.done ? ' taken' : ''}`} style={{ marginBottom: 10 }}>
            <Link to={`/meds/${med.id}`} aria-label={`تفاصيل ${med.name}`}><MedThumb med={med} /></Link>
            <div className="grow">
              <div className="row wrap" style={{ gap: 8 }}>
                <span className="badge primary"><Repeat aria-hidden />{intervalLabel(med.interval_hours || 24)}</span>
                {late && <span className="badge warn">متأخرة</span>}
              </div>
              <div className="dose-name">{med.name}{med.strength ? <span className="muted small"> {med.strength}</span> : null}</div>
              <div className="dose-meta">
                {st.done ? 'اكتملت كل الجرعات ✓'
                  : !st.started && !due ? 'لم تبدأ بعد. سجّل أول جرعة عند أخذها'
                  : [progress, st.remaining !== null ? `باقي ${countAr(st.remaining, 'جرعة', 'جرعتان', 'جرعات', 'جرعة')}` : ''].filter(Boolean).join(' · ')}
              </div>
              {slot && !st.done && <div className="small" style={{ marginTop: 4, fontWeight: 600 }}><Clock size={16} style={{ verticalAlign: '-3px' }} /> {isDue ? 'حان موعدها' : st.started ? 'الجرعة القادمة' : 'أول جرعة'}: {relativeDue(slot.date, slot.time, now.date)}</div>}
            </div>
            {st.done ? (
              <div className="dose-done"><span className="row" style={{ gap: 6 }}><CheckCircle2 aria-hidden />اكتمل العلاج</span></div>
            ) : !st.started && !due ? (
              <div className="dose-actions">
                <button className="btn btn-primary" onClick={() => take(med, new Date(), null)}><Check />أخذت أول جرعة الآن</button>
                <button className="btn btn-secondary" onClick={() => { setEarlier(med); setWhen(''); }} aria-label="أخذتها في وقت سابق"><History /></button>
                <Link className="btn btn-ghost btn-sm" style={{ gridColumn: '1 / -1' }} to={`/meds/${med.id}/edit`}><Clock />حدد موعد أول جرعة للتذكير</Link>
              </div>
            ) : isDue ? (
              <div className="dose-actions">
                <button className="btn btn-primary" onClick={() => take(med, new Date(), due)}><Check />أخذته</button>
                <button className="btn btn-secondary" onClick={() => { setEarlier(med); setWhen(''); }} aria-label="أخذتها في وقت آخر"><History /></button>
              </div>
            ) : (
              <div className="dose-done" style={{ color: 'var(--muted)' }}>
                <span className="small">{st.lastTaken ? `آخر جرعة: ${relativeDue(slotOf(st.lastTaken, tz).date, slotOf(st.lastTaken, tz).time, now.date)}` : ''}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => take(med, new Date(), due)}>أخذتها مبكرًا</button>
              </div>
            )}
          </article>
        );
      })}

      <Sheet open={!!earlier} onClose={() => setEarlier(null)} title="متى أخذتها؟">
        <div className="stack">
          <p className="muted small">اختر الوقت الذي أخذت فيه الجرعة فعلًا، ونحسب موعد الجرعة التالية منه.</p>
          <input type="datetime-local" className="input" value={when} max={new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)} onChange={(e) => setWhen(e.target.value)} aria-label="وقت أخذ الجرعة" />
          <button className="btn btn-primary btn-block" onClick={saveEarlier} disabled={!when || busy}>{busy ? <Spinner small /> : 'حفظ'}</button>
        </div>
      </Sheet>
    </section>
  );
}
