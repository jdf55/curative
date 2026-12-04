import { useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Trash2, TriangleAlert, Wand2 } from 'lucide-react';
import { useData } from '../state/data';
import { formatTime, gapLabel, GAP_OPTIONS } from '../lib/labels';
import { normalizeTimes, separationConflicts, suggestSeparatedTime } from '../../shared/schedule';
import type { Medication } from '../lib/types';
import { Spinner, useToast } from './ui';

/** "Keep this medicine N hours away from that one" rules, with clash warnings and one-tap fixes. */
export function SeparationCard({ med }: { med: Medication }) {
  const { meds, separations, addSeparation, removeSeparation, saveMed, now } = useData();
  const toast = useToast();
  const [other, setOther] = useState('');
  const [gap, setGap] = useState(120);
  const [busy, setBusy] = useState(false);
  const others = meds.filter((m) => m.id !== med.id && m.active);
  const mine = separations.filter((s) => s.med_a === med.id || s.med_b === med.id);
  const nameOf = (id: string) => meds.find((m) => m.id === id)?.name || '';
  const date = med.start_date > now.date ? med.start_date : now.date;
  const conflicts = useMemo(() => separationConflicts(meds.filter((m) => m.active), mine, date), [meds, mine, date]);

  const add = async () => {
    if (!other) return;
    setBusy(true);
    try { await addSeparation(med.id, other, gap); setOther(''); toast('أضفنا قاعدة الفصل ✓'); }
    catch { toast('تعذّرت الإضافة. ربما القاعدة موجودة مسبقًا.'); }
    finally { setBusy(false); }
  };

  const fix = async (myTime: string, otherTime: string, minutes: number) => {
    const to = suggestSeparatedTime(myTime, otherTime, minutes);
    const anchors = med.times.map((_, i) => med.time_anchors?.[i] || '');
    const n = normalizeTimes(med.times.map((t) => (t === myTime ? to : t)), med.times.map((t, i) => (t === myTime ? '' : anchors[i])));
    try { await saveMed({ times: n.times, time_anchors: n.anchors }, med.id); toast(`نقلنا موعد ${med.name} إلى ${formatTime(to)} ✓`); }
    catch { toast('تعذّر الحفظ'); }
  };

  return (
    <section className="card stack" aria-label="الفصل عن أدوية أخرى">
      <div className="row"><ArrowLeftRight color="var(--primary)" aria-hidden /><h2>مسافة عن أدوية أخرى</h2></div>
      <p className="muted small">بعض الأدوية لا تؤخذ مع بعض، ويحتاج بينها وقت (مثل الحديد والكالسيوم). أضف القاعدة وننبهك إذا تقاربت المواعيد. اسأل الصيدلي عن المدة المناسبة.</p>

      {conflicts.map((c, i) => {
        const iAmA = c.rule.med_a === med.id;
        const myTime = iAmA ? c.timeA : c.timeB, otherTime = iAmA ? c.timeB : c.timeA;
        const otherId = iAmA ? c.rule.med_b : c.rule.med_a;
        return (
          <div key={i} className="notice warn" style={{ flexDirection: 'column', gap: 8 }}>
            <div className="row"><TriangleAlert aria-hidden /><b>موعد متقارب</b></div>
            <p>{med.name} ({formatTime(myTime)}) و{nameOf(otherId)} ({formatTime(otherTime)}) {c.gap === 0 ? 'في نفس الوقت' : `بينهما ${c.gap} دقيقة فقط`}، والمطلوب {gapLabel(c.rule.min_minutes)} على الأقل.</p>
            <button className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => fix(myTime, otherTime, c.rule.min_minutes)}>
              <Wand2 />انقل {med.name} إلى {formatTime(suggestSeparatedTime(myTime, otherTime, c.rule.min_minutes))}
            </button>
          </div>
        );
      })}

      {mine.length > 0 && (
        <div className="list">
          {mine.map((s) => (
            <div key={s.id} className="list-item" style={{ cursor: 'default' }}>
              <ArrowLeftRight aria-hidden />
              <div className="grow"><b>{nameOf(s.med_a === med.id ? s.med_b : s.med_a)}</b><div className="muted small">مسافة {gapLabel(s.min_minutes)} على الأقل</div></div>
              <button className="icon-btn plain" aria-label="حذف القاعدة" onClick={() => removeSeparation(s.id).catch(() => toast('تعذّر الحذف'))}><Trash2 /></button>
            </div>
          ))}
        </div>
      )}

      {others.length === 0 ? <p className="tiny muted">أضف دواءً آخر أولًا لتستخدم هذه الميزة.</p> : (
        <div className="stack">
          <div className="field">
            <label htmlFor="sep-other">افصله عن</label>
            <select id="sep-other" className="select" value={other} onChange={(e) => setOther(e.target.value)}>
              <option value="">اختر دواءً</option>
              {others.filter((o) => !mine.some((s) => s.med_a === o.id || s.med_b === o.id)).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div className="chips" role="group" aria-label="المسافة">
            {GAP_OPTIONS.map((g) => <button key={g} className="chip" aria-pressed={gap === g} onClick={() => setGap(g)}>{gapLabel(g)}</button>)}
          </div>
          <button className="btn btn-soft btn-block" onClick={add} disabled={!other || busy}>{busy ? <Spinner small /> : <Plus />}أضف القاعدة</button>
        </div>
      )}
    </section>
  );
}
