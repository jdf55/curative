import { useState } from 'react';
import { Sun, Coffee, UtensilsCrossed, Soup, Moon } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { reanchor, normalizeTimes, TIME_RE, DEFAULT_ROUTINE, type Routine } from '../../shared/schedule';
import { countAr } from '../lib/labels';
import { Spinner, useToast } from './ui';

const FIELDS: { key: keyof Routine; label: string; icon: typeof Sun }[] = [
  { key: 'wake_time', label: 'أستيقظ', icon: Sun },
  { key: 'breakfast_time', label: 'الفطور', icon: Coffee },
  { key: 'lunch_time', label: 'الغداء', icon: Soup },
  { key: 'dinner_time', label: 'العشاء', icon: UtensilsCrossed },
  { key: 'bed_time', label: 'أنام', icon: Moon },
];

/** The user's daily routine. Medicines tied to it ("قبل النوم", "قبل الفطور") move automatically when it changes. */
export function RoutineCard() {
  const { profile, updateProfile } = useAuth();
  const { meds, saveMed } = useData();
  const toast = useToast();
  const current: Routine = { ...DEFAULT_ROUTINE, ...(profile ? Object.fromEntries(FIELDS.map((f) => [f.key, profile[f.key]])) : {}) } as Routine;
  const [r, setR] = useState<Routine>(current);
  const [busy, setBusy] = useState(false);
  const dirty = FIELDS.some((f) => r[f.key] !== current[f.key]);
  const valid = FIELDS.every((f) => TIME_RE.test(r[f.key]));

  const save = async () => {
    setBusy(true);
    try {
      await updateProfile(r);
      let moved = 0;
      for (const m of meds) {
        const next = reanchor(m.times, m.time_anchors, r);
        if (!next) continue;
        const n = normalizeTimes(next, m.time_anchors);
        await saveMed({ times: n.times, time_anchors: n.anchors }, m.id);
        moved++;
      }
      toast(moved ? `حفظنا روتينك وعدّلنا أوقات ${countAr(moved, 'دواء', 'دواءين', 'أدوية', 'دواءً')} ✓` : 'حفظنا روتينك ✓');
    } catch {
      toast('تعذّر الحفظ. حاول مرة أخرى.');
    } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <p className="muted small">الأدوية المرتبطة بروتينك (مثل «قبل الفطور» أو «قبل النوم») تتعدل أوقاتها تلقائيًا عند تغيير هذه الأوقات.</p>
      <div className="field-row">
        {FIELDS.map(({ key, label, icon: I }) => (
          <div className="field" key={key} style={{ flexBasis: 140 }}>
            <label htmlFor={`r-${key}`} className="row" style={{ gap: 6 }}><I size={18} aria-hidden />{label}</label>
            <input id={`r-${key}`} type="time" className="input" value={r[key]} onChange={(e) => setR({ ...r, [key]: e.target.value })} />
          </div>
        ))}
      </div>
      {dirty && <button className="btn btn-primary btn-block" onClick={save} disabled={busy || !valid}>{busy ? <Spinner small /> : 'حفظ الروتين'}</button>}
    </div>
  );
}
