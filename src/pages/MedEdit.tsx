import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Camera, ImagePlus, Keyboard, RefreshCw, Sparkles, CircleAlert, Check } from 'lucide-react';
import { useData } from '../state/data';
import { useAuth } from '../state/auth';
import { MedFormFields, toLocalInput, type FormState } from '../components/MedFormFields';
import { ConfirmSheet, Spinner, useToast } from '../components/ui';
import { AiConsent } from '../components/AiConsent';
import { api, ApiError } from '../lib/api';
import { blobToBase64, compressImage } from '../lib/image';
import { countAr, errorText, FORM_LABEL, presetTimes, timesSummary } from '../lib/labels';
import type { MedDraft, MedInput } from '../lib/types';
import { addDays, anchorTime, normalizeTimes, slotOf, TIME_RE, type Anchor } from '../../shared/schedule';
import { supabase, PHOTO_BUCKET } from '../lib/supabase';

const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

interface ExtractResult { is_medication: boolean; image_quality: string; meds: MedDraft[]; note_ar: string }

export function MedEdit() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { profile } = useAuth();
  const { meds, logs, saveMed, uploadPhoto, now, logDose } = useData();
  const existing = useMemo(() => meds.find((m) => m.id === id), [meds, id]);
  const started = !!existing && logs.some((l) => l.medication_id === existing.id && l.status === 'taken');
  const fileRef = useRef<HTMLInputElement>(null);

  const blank: FormState = {
    name: '', generic_name: '', strength: '', form: 'tablet', dose_amount: '', times: ['09:00'], anchors: [],
    everyDay: true, days: [], ongoing: true, duration: '', start_date: now.date, with_food: 'any', color: 'green', notes: '',
    scheduleType: 'fixed', intervalHours: '24', totalDoses: '', firstDose: '',
  };
  const [f, setF] = useState<FormState>(blank);
  const [mode, setMode] = useState<'choose' | 'scanning' | 'pick' | 'form'>(id || params.get('manual') ? 'form' : 'choose');
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(true);
  const [scan, setScan] = useState<ExtractResult | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [scanErr, setScanErr] = useState('');

  useEffect(() => {
    if (!existing) return;
    const days = existing.end_date ? Math.round((Date.parse(existing.end_date) - Date.parse(existing.start_date)) / 86400000) + 1 : 0;
    setF({
      name: existing.name, generic_name: existing.generic_name || '', strength: existing.strength || '', form: existing.form,
      dose_amount: existing.dose_amount || '', times: existing.times.length ? existing.times : ['09:00'], anchors: existing.time_anchors || [],
      everyDay: !existing.days_of_week?.length || existing.days_of_week.length === 7, days: existing.days_of_week || [],
      ongoing: !existing.end_date, duration: days ? String(days) : '', start_date: existing.start_date,
      with_food: existing.with_food, color: existing.color, notes: existing.notes || '',
      scheduleType: existing.schedule_type || 'fixed', intervalHours: String(existing.interval_hours || 24), totalDoses: existing.total_doses ? String(existing.total_doses) : '',
      firstDose: existing.first_dose_at ? toLocalInput(new Date(existing.first_dose_at)) : '',
    });
  }, [existing]);

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  const set = (p: Partial<FormState>) => { setDirty(true); setF((s) => ({ ...s, ...p })); };

  /** AI drafts may tie times to the routine ("قبل النوم"); compute the clock time from this user's routine. */
  const draftTimes = (d: MedDraft) => {
    const raw = d.times?.length ? d.times : presetTimes(1);
    const anchors = (d.time_anchors || []).slice(0, raw.length);
    return { times: raw.map((t, i) => (anchors[i] ? anchorTime(anchors[i] as Anchor, profile) || t : t)), anchors };
  };

  const fromDraft = (d: MedDraft): FormState => ({
    ...blank,
    name: d.name || '', generic_name: d.generic_name || '', strength: d.strength || '', form: d.form || 'tablet',
    dose_amount: d.dose_amount || '', ...draftTimes(d),
    ...(d.interval_hours ? { scheduleType: 'interval' as const, intervalHours: String(d.interval_hours), totalDoses: d.total_doses ? String(d.total_doses) : '' } : {}),
    ongoing: !d.duration_days, duration: d.duration_days ? String(d.duration_days) : '',
    with_food: d.with_food || 'any', notes: d.notes || '',
  });

  const onFile = async (file?: File) => {
    if (!file) return;
    setScanErr('');
    if (existing || mode === 'form') {
      // editing: just attach/replace the photo, never overwrite what the user typed
      try {
        const blob = await compressImage(file);
        if (photo) URL.revokeObjectURL(photo.url);
        setPhoto({ blob, url: URL.createObjectURL(blob) });
        setKeepPhoto(true);
      } catch { toast('تعذر فتح الصورة. جرّب صورة أخرى.'); }
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setMode('scanning');
    try {
      const blob = await compressImage(file);
      if (photo) URL.revokeObjectURL(photo.url);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      const res = await api<ExtractResult>('ai/extract', { image: await blobToBase64(blob), mime: 'image/jpeg' });
      setScan(res);
      if (!res.is_medication || !res.meds.length) {
        setScanErr(res.note_ar || 'لم نتعرف على دواء في الصورة. جرّب صورة أوضح للعلبة من الأمام.');
        setMode('choose');
      } else if (res.meds.length === 1) {
        setF(fromDraft(res.meds[0]));
        setMode('form');
      } else {
        setPicked(res.meds.map((_, i) => i));
        setMode('pick');
      }
    } catch (e) {
      setScanErr(e instanceof ApiError ? errorText(e.code) : 'تعذّرت قراءة الصورة. جرّب صورة أخرى.');
      setMode('choose');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const validate = (s: FormState) => {
    const e: Record<string, string> = {};
    if (!s.name.trim()) e.name = 'اكتب اسم الدواء';
    if (s.scheduleType === 'interval') {
      const h = Number(toLatinDigits(s.intervalHours));
      if (!h || h < 1 || h > 720) e.interval = 'اكتب عدد الساعات بين الجرعات (من 1 إلى 720)';
      const t = s.totalDoses ? Number(toLatinDigits(s.totalDoses)) : 0;
      if (s.totalDoses && (!t || t < 1 || t > 365)) e.total = 'اكتب عدد الجرعات (من 1 إلى 365) أو اتركه فارغًا';
      if (!started && (!s.firstDose || Number.isNaN(new Date(s.firstDose).getTime()))) e.firstDose = 'اختر موعد أول جرعة حتى نذكّرك بها';
      return e;
    }
    const times = [...new Set(s.times)];
    if (!times.length || times.some((t) => !TIME_RE.test(t))) e.times = 'تأكد من أوقات التذكير';
    if (!s.everyDay && !s.days.length) e.days = 'اختر يومًا واحدًا على الأقل';
    const dur = Number(toLatinDigits(s.duration));
    if (!s.ongoing && (!dur || dur < 1 || dur > 365)) e.duration = 'اكتب عدد الأيام (من 1 إلى 365)';
    return e;
  };

  const toInput = (s: FormState, photo_path: string | null | undefined): Partial<MedInput> => {
    const dur = Number(toLatinDigits(s.duration));
    const common = {
      name: s.name.trim(), generic_name: s.generic_name.trim() || null, strength: s.strength.trim() || null, form: s.form,
      dose_amount: s.dose_amount.trim() || null, with_food: s.with_food, color: s.color, notes: s.notes.trim() || null,
      ...(photo_path !== undefined ? { photo_path } : {}),
    };
    if (s.scheduleType === 'interval') {
      return {
        ...common, schedule_type: 'interval', times: [], time_anchors: [], days_of_week: null, end_date: null,
        start_date: existing?.start_date || now.date,
        interval_hours: Number(toLatinDigits(s.intervalHours)), total_doses: s.totalDoses ? Number(toLatinDigits(s.totalDoses)) : null,
        ...(started ? {} : { first_dose_at: s.firstDose ? new Date(s.firstDose).toISOString() : null }),
      };
    }
    return {
      schedule_type: 'fixed', interval_hours: null, total_doses: null,
      name: s.name.trim(), generic_name: s.generic_name.trim() || null, strength: s.strength.trim() || null, form: s.form,
      dose_amount: s.dose_amount.trim() || null, with_food: s.with_food, color: s.color, notes: s.notes.trim() || null,
      ...(() => { const n = normalizeTimes(s.times, s.anchors); return { times: n.times, time_anchors: n.anchors }; })(),
      days_of_week: s.everyDay || s.days.length === 7 ? null : [...s.days].sort(),
      start_date: s.start_date || now.date,
      end_date: s.ongoing ? null : addDays(s.start_date || now.date, dur - 1),
      ...(photo_path !== undefined ? { photo_path } : {}),
    };
  };

  const save = async () => {
    const e = validate(f);
    setErrors(e);
    if (Object.keys(e).length) {
      toast('بعض المعلومات ناقصة. صحّح الحقل المحدد باللون الأحمر.');
      const first = Object.keys(e)[0];
      const el = document.getElementById(({ name: 'name', duration: 'dur', times: 'times-field', interval: 'ih', total: 'td', firstDose: 'first-dose' } as Record<string, string>)[first] || 'days-field');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (el instanceof HTMLInputElement) setTimeout(() => el.focus(), 300);
      return;
    }
    setBusy(true);
    try {
      // save the medicine first; the photo follows in the background so a slow upload never blocks saving
      const med = await saveMed(toInput(f, undefined), existing?.id);
      // a first dose time that already passed counts as taken
      if (f.scheduleType === 'interval' && !started && f.firstDose) {
        const at = new Date(f.firstDose);
        if (at.getTime() <= Date.now() + 60_000) {
          const slot = slotOf(at, profile?.timezone || 'Asia/Riyadh');
          await logDose(med.id, slot.date, slot.time, 'taken', at.toISOString()).catch(() => {});
        }
      }
      toast(existing ? 'حفظنا التعديلات ✓' : `أضفنا ${med.name} ✓`);
      nav(existing ? `/meds/${med.id}` : '/today', { replace: true });
      if (photo && keepPhoto) attachPhoto(photo.blob, [med.id], existing?.photo_path || null);
    } catch {
      toast('تعذّر الحفظ. تأكد من اتصال الإنترنت ثم اضغط «حفظ» مرة أخرى.');
      setBusy(false);
    }
  };

  const attachPhoto = (blob: Blob, medIds: string[], oldPath: string | null) => {
    (async () => {
      try {
        const path = await uploadPhoto(blob);
        for (const mid of medIds) await saveMed({ photo_path: path }, mid);
        if (oldPath) await supabase.storage.from(PHOTO_BUCKET).remove([oldPath]);
      } catch {
        toast('حفظنا الدواء، لكن تعذّر رفع الصورة بسبب الاتصال. تقدر تضيفها لاحقًا من «تعديل».');
      }
    })();
  };

  const saveMany = async () => {
    if (!scan) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const i of picked) ids.push((await saveMed(toInput(fromDraft(scan.meds[i]), undefined))).id);
      if (photo && keepPhoto) attachPhoto(photo.blob, ids, null);
      toast(`أضفنا ${countAr(picked.length, 'دواء', 'دواءين', 'أدوية', 'دواءً')} ✓. راجع أوقاتها في «أدويتي»`);
      nav('/meds', { replace: true });
    } catch {
      toast('تعذر حفظ بعض الأدوية. حاول مرة أخرى.');
      setBusy(false);
    }
  };

  const aiOk = !!profile?.ai_consent_at;

  return (
    <main className="page no-nav">
      <header className="topbar">
        <button className="icon-btn" onClick={() => (mode === 'form' && dirty ? setLeaveOpen(true) : mode === 'form' && !existing && scan ? setMode('choose') : nav(-1))} aria-label="رجوع"><ArrowRight /></button>
        <h1 style={{ fontSize: '1.3rem' }}>{existing ? 'تعديل الدواء' : 'إضافة دواء'}</h1>
        <span style={{ width: 48 }} />
      </header>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />

      {mode === 'choose' && !existing && (
        <div className="stack-lg">
          {scanErr && <div className="notice warn" role="alert"><CircleAlert aria-hidden /><p>{scanErr}</p></div>}
          {aiOk ? (
            <button className="card card-link stack center" onClick={() => fileRef.current?.click()} style={{ cursor: 'pointer', padding: 28, border: '2px dashed var(--primary)', background: 'var(--primary-soft)' }}>
              <span className="empty" style={{ padding: 0 }}><span className="ic" style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}><Camera /></span></span>
              <h2>صوّر علبة الدواء أو الوصفة</h2>
              <p className="muted small">نقرأ الاسم والجرعة والأوقات من الصورة، وأنت تراجعها قبل الحفظ.</p>
            </button>
          ) : <AiConsent />}
          {aiOk && (
            <button className="btn btn-secondary btn-block" onClick={() => { if (fileRef.current) { fileRef.current.removeAttribute('capture'); fileRef.current.click(); fileRef.current.setAttribute('capture', 'environment'); } }}>
              <ImagePlus />اختر صورة من المعرض
            </button>
          )}
          <div className="row" style={{ gap: 12 }}><hr className="sep grow" /><span className="muted small">أو</span><hr className="sep grow" /></div>
          <button className="btn btn-secondary btn-block" onClick={() => { setF(blank); setMode('form'); }}><Keyboard />أدخل البيانات يدويًا</button>
          <div className="notice"><Sparkles aria-hidden /><p>نصيحة: صوّر الوجه الأمامي للعلبة في مكان مضيء، واحرص أن يظهر الاسم والتركيز بوضوح.</p></div>
        </div>
      )}

      {mode === 'scanning' && (
        <div className="stack-lg center" aria-live="polite">
          {photo && <div className="scan-preview"><img src={photo.url} alt="الصورة المرسلة" /><div className="scanning" /></div>}
          <div className="row" style={{ justifyContent: 'center' }}><Spinner /><h2>نقرأ الصورة…</h2></div>
          <p className="muted small">عادةً يستغرق ذلك بضع ثوانٍ.</p>
        </div>
      )}

      {mode === 'pick' && scan && (
        <div className="stack-lg">
          <div className="notice ok"><Check aria-hidden /><p>وجدنا {countAr(scan.meds.length, 'دواء', 'دواءين', 'أدوية', 'دواءً')} في الصورة. اختر ما تريد إضافته:</p></div>
          <div className="list">
            {scan.meds.map((m, i) => (
              <label key={i} className="list-item">
                <input type="checkbox" checked={picked.includes(i)} onChange={() => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))} style={{ width: 26, height: 26, accentColor: 'var(--primary)' }} />
                <div className="grow">
                  <b>{m.name} {m.strength}</b>
                  <div className="muted small">{[m.form ? FORM_LABEL[m.form] : '', m.dose_amount, m.times?.length ? timesSummary(m.times) : 'الأوقات غير مذكورة، سنضبط التذكير على 9 صباحًا'].filter(Boolean).join(' · ')}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={(e) => { e.preventDefault(); setF(fromDraft(m)); setMode('form'); }}>عدّل</button>
              </label>
            ))}
          </div>
          {scan.note_ar && <p className="muted small">{scan.note_ar}</p>}
          <label className="row"><input type="checkbox" checked={keepPhoto} onChange={(e) => setKeepPhoto(e.target.checked)} style={{ width: 24, height: 24, accentColor: 'var(--primary)' }} />احفظ الصورة مع الأدوية</label>
          <button className="btn btn-primary btn-block" disabled={!picked.length || busy} onClick={saveMany}>{busy ? <Spinner small /> : `أضف ${countAr(picked.length, 'دواء', 'دواءين', 'أدوية', 'دواءً')}`}</button>
        </div>
      )}

      {mode === 'form' && (
        <div className="stack-lg">
          {scan && !existing && (
            <div className="notice"><Sparkles aria-hidden />
              <div className="grow">
                <p>عبّأنا البيانات من الصورة. <b>راجعها جيدًا</b> وصحّح أي خطأ قبل الحفظ.</p>
                {scan.meds[0]?.confidence === 'low' && <p className="mt"><b>انتبه:</b> الصورة ليست واضحة تمامًا، فراجع الاسم والتركيز بعناية.</p>}
              </div>
            </div>
          )}
          {photo && (
            <div className="row card flat">
              <img src={photo.url} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 14 }} />
              <label className="row grow" style={{ cursor: 'pointer' }}><input type="checkbox" checked={keepPhoto} onChange={(e) => setKeepPhoto(e.target.checked)} style={{ width: 24, height: 24, accentColor: 'var(--primary)' }} />احفظ الصورة مع الدواء</label>
              <button className="icon-btn plain" aria-label="صورة أخرى" onClick={() => fileRef.current?.click()}><RefreshCw /></button>
            </div>
          )}
          {existing && !photo && aiOk && (
            <button className="btn btn-soft btn-block" onClick={() => fileRef.current?.click()}><Camera />{existing.photo_path ? 'تغيير صورة العلبة' : 'أضف صورة العلبة'}</button>
          )}
          <MedFormFields f={f} set={set} errors={errors} routine={profile || undefined} started={started} />
          <button className="btn btn-primary btn-block" onClick={save} disabled={busy}>{busy ? <Spinner small /> : existing ? 'حفظ التعديلات' : 'حفظ الدواء'}</button>
        </div>
      )}
      <ConfirmSheet open={leaveOpen} onClose={() => setLeaveOpen(false)} title="تخرج بدون حفظ؟" danger confirmLabel="اخرج بدون حفظ" cancelLabel="ارجع للتعديل"
        onConfirm={() => { setLeaveOpen(false); nav(-1); }} body="التغييرات التي كتبتها لن تُحفظ." />
    </main>
  );
}
