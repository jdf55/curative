import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, Clock, Pause, Pencil, Play, Trash2, Utensils, StickyNote, Volume2, FlaskConical } from 'lucide-react';
import { useData } from '../state/data';
import { ConfirmSheet, MedThumb, useToast } from '../components/ui';
import { SeparationCard } from '../components/SeparationCard';
import { adherence, addDays } from '../../shared/schedule';
import { ANCHOR_LABEL, countAr, intervalLabel, daysSummary, FOOD_LABEL, FORM_LABEL, formatDateShort, formatTime, timesSummary } from '../lib/labels';
import { speak } from '../lib/speech';

export function MedDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { meds, logs, ready, now, setActive, deleteMed } = useData();
  const med = meds.find((m) => m.id === id);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);

  const stats = useMemo(() => {
    if (!med) return null;
    const ml = logs.filter((l) => l.medication_id === med.id);
    return { d7: adherence([{ ...med, active: true }], ml, addDays(now.date, -6), now.date, now.time), d30: adherence([{ ...med, active: true }], ml, addDays(now.date, -29), now.date, now.time) };
  }, [med, logs, now]);

  if (!ready) return <main className="page"><div className="skeleton" style={{ height: 220 }} /></main>;
  if (!med) return <main className="page"><p>لم نجد هذا الدواء.</p><Link to="/meds" className="btn btn-secondary mt">رجوع لأدويتي</Link></main>;

  const readAloud = () => {
    const text = `${med.name}. ${med.dose_amount || ''}. ${timesSummary(med.times).replace(/·/g, '،')}. ${med.with_food !== 'any' ? FOOD_LABEL[med.with_food] : ''}. ${med.notes || ''}`;
    if (!speak(text)) toast('القراءة الصوتية غير مدعومة في هذا المتصفح');
  };

  const toggle = async () => {
    setBusy(true);
    try { await setActive(med.id, !med.active); toast(med.active ? 'أوقفنا التذكير مؤقتًا' : 'استأنفنا التذكير ✓'); }
    catch { toast('تعذر الحفظ'); } finally { setBusy(false); }
  };

  const del = async () => {
    setBusy(true);
    try { await deleteMed(med.id); toast(`حذفنا ${med.name}`); nav('/meds', { replace: true }); }
    catch { toast('تعذر الحذف'); setBusy(false); }
  };

  const Row = ({ icon: I, label, value }: { icon: typeof Clock; label: string; value: string }) => (
    <div className="list-item" style={{ cursor: 'default' }}><I aria-hidden /><div className="grow"><div className="muted small">{label}</div><div style={{ fontWeight: 600 }}>{value}</div></div></div>
  );

  return (
    <main className="page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => nav(-1)} aria-label="رجوع"><ArrowRight /></button>
        <div className="row">
          <button className="icon-btn" onClick={readAloud} aria-label="اقرأ بصوت مسموع"><Volume2 /></button>
          <Link className="icon-btn" to={`/meds/${med.id}/edit`} aria-label="تعديل"><Pencil /></Link>
        </div>
      </header>

      <div className="stack-lg">
        <MedThumb med={med} large />
        <div>
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="badge primary">{FORM_LABEL[med.form]}</span>
            {!med.active && <span className="badge warn">موقوف مؤقتًا</span>}
            {med.end_date && med.end_date < now.date && <span className="badge">انتهت المدة</span>}
          </div>
          <h1 className="mt">{med.name} {med.strength && <span className="muted" style={{ fontSize: '1.1rem' }}>{med.strength}</span>}</h1>
          {med.generic_name && <p className="muted small" dir="ltr" style={{ textAlign: 'right' }}>{med.generic_name}</p>}
        </div>

        <div className="list">
          {med.schedule_type === 'interval' ? <Row icon={Clock} label="المواعيد" value={`${intervalLabel(med.interval_hours || 24)} من آخر جرعة أخذتها${med.total_doses ? ` · ${countAr(med.total_doses, 'جرعة', 'جرعتان', 'جرعات', 'جرعة')}` : ''}`} /> : <Row icon={Clock} label="الأوقات" value={med.times.map((t, i) => formatTime(t) + (med.time_anchors?.[i] ? ` (${ANCHOR_LABEL[med.time_anchors[i]]})` : '')).join('، ') || '—'} />}
          {med.dose_amount && <Row icon={FlaskConical} label="الجرعة" value={med.dose_amount} />}
          <Row icon={Utensils} label="الأكل" value={FOOD_LABEL[med.with_food]} />
          {med.schedule_type !== 'interval' && <Row icon={CalendarDays} label="الأيام والمدة" value={`${daysSummary(med.days_of_week)} · من ${formatDateShort(med.start_date)}${med.end_date ? ` إلى ${formatDateShort(med.end_date)}` : ' · مستمر'}`} />}
          {med.notes && <Row icon={StickyNote} label="ملاحظات" value={med.notes} />}
        </div>

        {stats && stats.d30.expected > 0 && (
          <section className="stat-grid" aria-label="الالتزام">
            <div className="stat"><b>{stats.d7.pct < 0 ? '—' : `${stats.d7.pct}%`}</b><span>الالتزام آخر 7 أيام</span></div>
            <div className="stat"><b>{stats.d30.pct < 0 ? '—' : `${stats.d30.pct}%`}</b><span>آخر 30 يومًا</span></div>
          </section>
        )}

        <SeparationCard med={med} />

        <div className="stack">
          <button className="btn btn-secondary btn-block" onClick={toggle} disabled={busy}>{med.active ? <><Pause />إيقاف التذكير مؤقتًا</> : <><Play />استئناف التذكير</>}</button>
          <button className="btn btn-danger btn-block" onClick={() => setConfirmDel(true)}><Trash2 />حذف الدواء</button>
        </div>
      </div>

      <ConfirmSheet open={confirmDel} onClose={() => setConfirmDel(false)} title={`حذف ${med.name}؟`} danger busy={busy} confirmLabel="نعم، احذفه نهائيًا" onConfirm={del}
        body="سيُحذف الدواء وسجل جرعاته وصورته نهائيًا ولا يمكن استرجاعها. إذا أردت إيقاف التذكير لفترة فقط، فاستخدم «إيقاف التذكير مؤقتًا»." />
    </main>
  );
}
