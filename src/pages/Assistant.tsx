import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, Mic, SendHorizontal, Volume2, X, RotateCcw, Square } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { api, ApiError } from '../lib/api';
import { blobToBase64, compressImage } from '../lib/image';
import { ANCHOR_LABEL, intervalLabel, errorText, FOOD_LABEL, formatDateShort, formatTime, gapLabel, presetTimes } from '../lib/labels';
import { speak, speechInputSupported, startDictation, stopSpeaking } from '../lib/speech';
import { AiConsent } from '../components/AiConsent';
import { useToast } from '../components/ui';
import type { MedForm, WithFood } from '../lib/types';
import { addDays, anchorTime, normalizeTimes, slotOf, type Anchor } from '../../shared/schedule';
import { nextLocal } from '../components/MedFormFields';

interface Action {
  type: 'add_medication' | 'update_medication' | 'pause_medication' | 'log_dose' | 'check_interactions' | 'scan_photo' | 'analyze_adherence' | 'add_separation';
  time_anchors?: string[]; separate_from_med_id?: string; gap_minutes?: number; interval_hours?: number; total_doses?: number; first_dose_time?: string;
  summary_ar: string; med_id?: string; name?: string; generic_name?: string; strength?: string; form?: MedForm; dose_amount?: string;
  times?: string[]; duration_days?: number; with_food?: WithFood; notes?: string; date?: string; time?: string; status?: 'taken' | 'skipped';
  state?: 'pending' | 'done' | 'cancelled' | 'running';
}
interface Msg { role: 'user' | 'assistant'; text: string; actions?: Action[]; suggestions?: string[]; error?: boolean }

const STARTERS = ['وش أدويتي اليوم؟', 'بديت دواء جديد', 'هل في تداخل بين أدويتي؟', 'كيف التزامي هذا الأسبوع؟'];

export function Assistant() {
  const { profile, session } = useAuth();
  const STORE = `dawai_chat:${session?.user.id || 'anon'}`;
  const { meds, saveMed, setActive, logDose, now, addSeparation } = useData();
  const nav = useNavigate();
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(STORE) || '[]'); } catch { return []; } });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const stopRef = useRef<() => void>();
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(msgs.slice(-30))); } catch { /* full */ } }, [msgs]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy]);
  useEffect(() => () => { stopRef.current?.(); stopSpeaking(); }, []);

  if (!profile?.ai_consent_at) {
    return <main className="page"><header className="topbar"><h1>المساعد الذكي</h1></header><AiConsent /></main>;
  }

  const send = async (raw?: string) => {
    const t = (raw ?? text).trim();
    if (!t || busy) return;
    setText('');
    const next: Msg[] = [...msgs, { role: 'user', text: t }];
    setMsgs(next);
    setBusy(true);
    try {
      const res = await api<{ reply: string; actions: Action[]; suggestions: string[] }>('ai/chat', {
        messages: next.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text })).slice(-12),
      });
      setMsgs((m) => [...m, { role: 'assistant', text: res.reply, actions: res.actions.map((a) => ({ ...a, state: 'pending' })), suggestions: res.suggestions }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', text: errorText(e instanceof ApiError ? e.code : ''), error: true }]);
    } finally { setBusy(false); }
  };

  const scan = async (file?: File) => {
    if (!file) return;
    setMsgs((m) => [...m, { role: 'user', text: '📷 أرسلت صورة دواء' }]);
    setBusy(true);
    try {
      const blob = await compressImage(file);
      const res = await api<{ is_medication: boolean; meds: Action[]; note_ar: string }>('ai/extract', { image: await blobToBase64(blob), mime: 'image/jpeg' });
      if (!res.is_medication) {
        setMsgs((m) => [...m, { role: 'assistant', text: res.note_ar || 'ما قدرت أتعرف على دواء في الصورة. جرّب تصوير الوجه الأمامي للعلبة في مكان مضيء.' }]);
      } else {
        const actions: Action[] = res.meds.map((d) => ({
          ...d, type: 'add_medication', state: 'pending',
          times: d.times?.length ? d.times : presetTimes(1),
          summary_ar: '',
        }));
        setMsgs((m) => [...m, { role: 'assistant', text: `قرأت الصورة ولقيت ${actions.length === 1 ? 'دواءً واحدًا' : actions.length === 2 ? 'دواءين' : `${actions.length} أدوية`}. راجع التفاصيل واضغط «تأكيد» للإضافة. ${res.note_ar || ''}`.trim(), actions }]);
      }
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', text: errorText(e instanceof ApiError ? e.code : ''), error: true }]);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const setActionState = (mi: number, ai: number, state: Action['state']) =>
    setMsgs((m) => m.map((msg, i) => (i !== mi ? msg : { ...msg, actions: msg.actions?.map((a, j) => (j === ai ? { ...a, state } : a)) })));

  const run = async (mi: number, ai: number, a: Action) => {
    setActionState(mi, ai, 'running');
    try {
      switch (a.type) {
        case 'add_medication': {
          const r = resolve(a);
          const saved = await saveMed({
            name: (a.name || '').slice(0, 80), generic_name: a.generic_name || null, strength: a.strength || null, form: a.form || 'tablet',
            dose_amount: a.dose_amount || null, with_food: a.with_food || 'any', notes: a.notes || null,
            ...(a.interval_hours ? { schedule_type: 'interval' as const, interval_hours: a.interval_hours, total_doses: a.total_doses || null, times: [], time_anchors: [], first_dose_at: (() => { const d = firstDoseOf(a); return d && a.first_dose_time !== 'now' ? d.toISOString() : null; })() } : { times: r.times, time_anchors: r.anchors }),
            start_date: now.date, end_date: a.duration_days && !a.interval_hours ? addDays(now.date, a.duration_days - 1) : null,
          });
          if (a.interval_hours && a.first_dose_time === 'now') {
            const slot = slotOf(new Date(), profile?.timezone || 'Asia/Riyadh');
            await logDose(saved.id, slot.date, slot.time, 'taken');
          }
          break;
        }
        case 'update_medication': {
          const patch: Record<string, unknown> = {};
          if (a.times?.length) { const r = resolve(a); patch.times = r.times; patch.time_anchors = r.anchors; }
          if (a.dose_amount) patch.dose_amount = a.dose_amount;
          if (a.strength) patch.strength = a.strength;
          if (a.with_food) patch.with_food = a.with_food;
          if (a.notes) patch.notes = a.notes;
          if (a.name) patch.name = a.name;
          if (a.duration_days) patch.end_date = addDays(now.date, a.duration_days - 1);
          if (!Object.keys(patch).length) throw new Error('nothing');
          await saveMed(patch, a.med_id);
          break;
        }
        case 'pause_medication': await setActive(a.med_id!, false); break;
        case 'add_separation': await addSeparation(a.med_id!, a.separate_from_med_id!, Number(a.gap_minutes) || 60); break;
        case 'log_dose': await logDose(a.med_id!, a.date || now.date, a.time!, a.status || 'taken'); break;
        case 'check_interactions': nav('/insights?check=1'); return;
        case 'analyze_adherence': nav('/insights?coach=1'); return;
        case 'scan_photo': setActionState(mi, ai, 'done'); fileRef.current?.click(); return;
      }
      setActionState(mi, ai, 'done');
      toast('تم ✓');
    } catch {
      setActionState(mi, ai, 'pending');
      toast('تعذر التنفيذ. راجع البيانات وحاول مرة أخرى.');
    }
  };

  const mic = () => {
    if (listening) { stopRef.current?.(); return; }
    setListening(true);
    stopRef.current = startDictation(
      (t, final) => { setText(t); if (final) setTimeout(() => taRef.current?.focus(), 50); },
      (err) => { setListening(false); if (err && err !== 'no-speech' && err !== 'aborted') toast('تعذر تشغيل الميكروفون. تأكد من السماح للموقع باستخدامه.'); },
    );
  };

  /** Times for an action, using the user's own routine for anchored ones («قبل النوم» → their bedtime). */
  const resolve = (a: Action) => {
    const raw = a.times?.length ? a.times : presetTimes(1);
    const anchors = raw.map((_, i) => a.time_anchors?.[i] || '');
    return normalizeTimes(raw.map((t, i) => (anchors[i] ? anchorTime(anchors[i] as Anchor, profile) || t : t)), anchors);
  };
  const timesText = (a: Action) => { const r = resolve(a); return r.times.map((t, i) => formatTime(t) + (r.anchors[i] ? ` (${ANCHOR_LABEL[r.anchors[i]]})` : '')).join('، '); };

  /** First dose moment for interval medicines: "now", an HH:MM, or a routine anchor → next occurrence. */
  const firstDoseOf = (a: Action): Date | null => {
    if (a.first_dose_time === 'now') return new Date();
    const anchor = a.time_anchors?.[0];
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/.test(a.first_dose_time || '') ? a.first_dose_time! : anchor ? anchorTime(anchor as Anchor, profile) : null;
    return hhmm ? new Date(nextLocal(hhmm)) : null;
  };
  const fmtWhen = (d: Date) => `${d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long' })} ${formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)}`;

  /** What will actually happen, built from the action's real fields (never from the model's own summary). */
  const describe = (a: Action): { title: string; lines: string[] } => {
    const med = meds.find((m) => m.id === a.med_id);
    const times = (t?: string[]) => (t || []).map(formatTime).join('، ');
    switch (a.type) {
      case 'add_medication': {
        if (a.interval_hours) return { title: `إضافة دواء: ${a.name}${a.strength ? ' ' + a.strength : ''}`, lines: [
          `${intervalLabel(a.interval_hours)} من آخر جرعة تأخذها`,
          a.total_doses ? `عدد الجرعات: ${a.total_doses}` : 'مستمر',
          a.dose_amount ? `الجرعة: ${a.dose_amount}` : '',
          (() => { const d = firstDoseOf(a); return d ? (a.first_dose_time === 'now' ? 'أول جرعة: أخذتها الآن' : `أول جرعة: ${fmtWhen(d)}`) : 'أول جرعة: حددها من صفحة اليوم عند أخذها'; })(),
        ].filter(Boolean) };
        return { title: `إضافة دواء: ${a.name}${a.strength ? ' ' + a.strength : ''}`, lines: [
          `التذكير: ${timesText(a)}`,
          a.dose_amount ? `الجرعة: ${a.dose_amount}` : '',
          a.with_food && a.with_food !== 'any' ? FOOD_LABEL[a.with_food] : '',
          a.generic_name ? `المادة الفعالة: ${a.generic_name}` : '',
          a.notes ? `ملاحظة: ${a.notes}` : '',
          a.duration_days ? `عدد الأيام: ${a.duration_days} (حتى ${formatDateShort(addDays(now.date, a.duration_days - 1))})` : 'المدة: مستمر',
        ].filter(Boolean) };
      }
      case 'update_medication': {
        const lines: string[] = [];
        if (a.times?.length) lines.push(`الأوقات: ${times(med?.times)} ← ${timesText(a)}`);
        if (a.dose_amount) lines.push(`الجرعة: ${med?.dose_amount || '—'} ← ${a.dose_amount}`);
        if (a.strength) lines.push(`التركيز:${med?.strength || '—'} ← ${a.strength}`);
        if (a.with_food) lines.push(`الأكل:${med ? FOOD_LABEL[med.with_food] : '—'} ← ${FOOD_LABEL[a.with_food]}`);
        if (a.name) lines.push(`الاسم: ${med?.name} ← ${a.name}`);
        if (a.duration_days) lines.push(`ينتهي التذكير في ${formatDateShort(addDays(now.date, a.duration_days - 1))}`);
        if (a.notes) lines.push(`ملاحظة: ${a.notes}`);
        return { title: `تعديل ${med?.name || 'الدواء'}`, lines: lines.length ? lines : ['لا يوجد تغيير واضح'] };
      }
      case 'pause_medication': return { title: `إيقاف تذكير ${med?.name || ''} مؤقتًا`, lines: ['تقدر تستأنفه في أي وقت من صفحة الدواء'] };
      case 'log_dose': return { title: `تسجيل جرعة ${med?.name || ''}`, lines: [`موعد ${a.time ? formatTime(a.time) : ''} ${a.date && a.date !== now.date ? `بتاريخ ${formatDateShort(a.date)}` : 'اليوم'}`, a.status === 'skipped' ? 'الحالة: تخطيتها' : 'الحالة: أخذتها'] };
      case 'add_separation': return { title: 'مسافة بين دواءين', lines: [`${med?.name || ''} و${meds.find((m) => m.id === a.separate_from_med_id)?.name || ''}`, `لا يقل الفرق بين موعديهما عن ${gapLabel(Number(a.gap_minutes) || 60)}`] };
      case 'check_interactions': return { title: 'فحص التداخل بين أدويتك', lines: [] };
      case 'analyze_adherence': return { title: 'تحليل التزامك بالأدوية', lines: [] };
      case 'scan_photo': return { title: 'تصوير علبة دواء أو وصفة', lines: [] };
    }
  };

  return (
    <main className="page" style={{ paddingBottom: 'calc(var(--nav-h) + 130px + var(--safe-b))' }}>
      <header className="topbar">
        <div className="title"><span className="eyebrow">اكتب أو تكلم بالعربي</span><h1>المساعد الذكي</h1></div>
        {msgs.length > 0 && <button className="icon-btn" aria-label="محادثة جديدة" onClick={() => { setMsgs([]); stopSpeaking(); }}><RotateCcw /></button>}
      </header>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => scan(e.target.files?.[0])} />

      <div className="chat" aria-live="polite">
        {msgs.length === 0 && (
          <div className="stack-lg">
            <div className="bubble bot">
              أهلًا{profile.display_name ? ` ${profile.display_name.split(' ')[0]}` : ''} 👋 أنا مساعدك في دوائي.
              {'\n'}أقدر أضيف أدويتك وأضبط مواعيدها، وأسجّل جرعاتك، وأقرأ صورة العلبة، وأشرح لك التزامك. وش تحتاج؟
            </div>
            <div className="chips">
              {STARTERS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
              <button className="chip" onClick={() => fileRef.current?.click()}><Camera />صوّر دواء</button>
            </div>
          </div>
        )}

        {msgs.map((m, mi) => (
          <div key={mi} className="stack" style={{ gap: 8 }}>
            <div className={`bubble ${m.role === 'user' ? 'me' : 'bot'}`} style={m.error ? { borderColor: 'var(--danger)', color: 'var(--danger)' } : undefined}>
              {m.text}
              {m.role === 'assistant' && !m.error && (
                <div className="bubble-tools"><button className="btn btn-ghost btn-sm" onClick={() => speak(m.text)} aria-label="اقرأ الرد بصوت مسموع"><Volume2 />استمع</button></div>
              )}
            </div>
            {m.actions?.map((a, ai) => (
              <div key={ai} className={`action-card${a.state === 'done' ? ' done' : a.state === 'cancelled' ? ' cancelled' : ''}`}>
                {(() => { const d = describe(a); return (<>
                  <p style={{ fontWeight: 700 }}>{d.title}</p>
                  {d.lines.length > 0 && <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 20 }}>{d.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
                </>); })()}
                {a.state === 'done' ? <p className="row mt" style={{ color: 'var(--ok)', fontWeight: 700 }}><Check />تم التنفيذ</p>
                  : a.state === 'cancelled' ? <p className="muted small mt">أُلغي</p>
                  : (
                    <div className="row mt">
                      <button className="btn btn-primary btn-sm grow" disabled={a.state === 'running'} onClick={() => run(mi, ai, a)}>
                        {a.state === 'running' ? <span className="spinner sm" /> : <Check />}
                        {['check_interactions', 'analyze_adherence'].includes(a.type) ? 'افتح' : a.type === 'scan_photo' ? 'صوّر الآن' : 'تأكيد'}
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => setActionState(mi, ai, 'cancelled')}><X />إلغاء</button>
                    </div>
                  )}
              </div>
            ))}
            {mi === msgs.length - 1 && m.suggestions && m.suggestions.length > 0 && !busy && (
              <div className="chips">{m.suggestions.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>
            )}
          </div>
        ))}
        {busy && <div className="bubble bot" aria-label="المساعد يكتب"><span className="typing"><i /><i /><i /></span></div>}
        <div ref={endRef} />
      </div>

      <p className="tiny muted center mt-lg">المساعد لا يُغني عن استشارة الطبيب أو الصيدلي. في الطوارئ اتصل بالإسعاف على 997.</p>

      <div className="composer">
        <form className="composer-inner" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <button type="button" className="icon-btn" aria-label="صوّر دواء" onClick={() => fileRef.current?.click()} disabled={busy}><Camera /></button>
          <textarea ref={taRef} rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? 'أسمعك…' : 'اكتب رسالتك…'} aria-label="رسالتك للمساعد" maxLength={1500}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); send(); } }} />
          {speechInputSupported() && !text.trim() ? (
            <button type="button" className={`icon-btn mic${listening ? ' on' : ''}`} aria-label={listening ? 'إيقاف التسجيل' : 'تحدث بصوتك'} onClick={mic}>{listening ? <Square /> : <Mic />}</button>
          ) : (
            <button type="submit" className="icon-btn send" aria-label="إرسال" disabled={busy || !text.trim()}><SendHorizontal style={{ transform: 'scaleX(-1)' }} /></button>
          )}
        </form>
      </div>
    </main>
  );
}
