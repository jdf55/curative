import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, ShieldAlert, TriangleAlert, Info, CheckCircle2, Clock, Flame, Lightbulb, ExternalLink, Utensils } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { addDays, adherence, dowOf, streak } from '../../shared/schedule';
import { DAY_SHORT, errorText, formatTime, gapLabel } from '../lib/labels';
import { api, ApiError } from '../lib/api';
import { AiConsent } from '../components/AiConsent';
import { Spinner, useToast } from '../components/ui';

interface Coach { headline_ar: string; tips: { title_ar: string; body_ar: string }[]; time_changes: { med_id: string; from: string; to: string; reason_ar: string }[] }
interface Pair { a: string; b: string; severity: 'major' | 'moderate' | 'minor'; summary_ar: string; advice_ar: string; source: string }
interface Inter { pairs: Pair[]; food_notes: { med: string; note_ar: string }[]; spacing?: { a: string; b: string; minutes: number; reason_ar: string }[]; summary_ar: string; checked: string[]; sources: string[]; candidate: string | null }

const SEV = {
  major: { label: 'تداخل مهم', cls: 'danger', icon: ShieldAlert },
  moderate: { label: 'يحتاج انتباهًا', cls: 'warn', icon: TriangleAlert },
  minor: { label: 'بسيط', cls: 'info', icon: Info },
} as const;

export function Insights() {
  const { profile } = useAuth();
  const { meds, logs, now, ready, saveMed, separations, addSeparation } = useData();
  const toast = useToast();
  const [params] = useSearchParams();
  const active = useMemo(() => meds.filter((m) => m.active), [meds]);
  const [coach, setCoach] = useState<Coach | null>(null);
  const [coachBusy, setCoachBusy] = useState(false);
  const [inter, setInter] = useState<Inter | null>(null);
  const [interBusy, setInterBusy] = useState(false);
  const [candidate, setCandidate] = useState('');
  const interRef = useRef<HTMLElement>(null);
  const coachRef = useRef<HTMLElement>(null);

  const s7 = useMemo(() => adherence(active, logs, addDays(now.date, -6), now.date, now.time), [active, logs, now]);
  const s30 = useMemo(() => adherence(active, logs, addDays(now.date, -29), now.date, now.time), [active, logs, now]);
  const st = useMemo(() => streak(active, logs, now.date, now.time), [active, logs, now]);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = addDays(now.date, i - 6);
    const a = adherence(active, logs, d, d, d === now.date ? now.time : '23:59');
    return { d, pct: a.pct, label: i === 6 ? 'اليوم' : DAY_SHORT[dowOf(d)] };
  }), [active, logs, now]);
  const perMed = useMemo(() => active.map((m) => ({ m, a: adherence([m], logs.filter((l) => l.medication_id === m.id), addDays(now.date, -29), now.date, now.time) })).filter((x) => x.a.expected > 0), [active, logs, now]);

  const runCoach = async () => {
    setCoachBusy(true);
    try { setCoach(await api<Coach>('ai/coach')); }
    catch (e) { toast(errorText(e instanceof ApiError ? e.code : '')); }
    finally { setCoachBusy(false); }
  };
  const runInter = async (cand?: string) => {
    setInterBusy(true);
    try { setInter(await api<Inter>('ai/interactions', { candidate: cand || '' })); }
    catch (e) { toast(errorText(e instanceof ApiError ? e.code : '')); }
    finally { setInterBusy(false); }
  };
  const applyChange = async (c: Coach['time_changes'][number]) => {
    const med = meds.find((m) => m.id === c.med_id);
    if (!med) return;
    try {
      await saveMed({ times: [...new Set(med.times.map((t) => (t === c.from ? c.to : t)))].sort() }, med.id);
      setCoach((x) => x && { ...x, time_changes: x.time_changes.filter((y) => y !== c) });
      toast(`غيّرنا تذكير ${med.name} إلى ${formatTime(c.to)} ✓`);
    } catch { toast('تعذر الحفظ'); }
  };

  const aiOk = !!profile?.ai_consent_at;
  useEffect(() => {
    if (!ready || !aiOk) return;
    if (params.get('check')) { interRef.current?.scrollIntoView({ behavior: 'smooth' }); if (!inter && active.length > 1) runInter(); }
    if (params.get('coach')) { coachRef.current?.scrollIntoView({ behavior: 'smooth' }); if (!coach) runCoach(); }
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const pctText = (p: number) => (p < 0 ? '—' : `${p}%`);

  return (
    <main className="page">
      <header className="topbar"><div className="title"><span className="eyebrow">آخر 30 يومًا</span><h1>التقارير</h1></div></header>

      <div className="stack-lg">
        <section className="stat-grid" aria-label="ملخص الالتزام">
          <div className="stat"><b>{pctText(s7.pct)}</b><span>الالتزام آخر 7 أيام</span></div>
          <div className="stat"><b>{pctText(s30.pct)}</b><span>آخر 30 يومًا</span></div>
          <div className="stat"><b className="row" style={{ gap: 6 }}><Flame size={24} color="var(--warn)" />{st}</b><span>أيام التزام متواصل</span></div>
          <div className="stat"><b>{s30.missed}</b><span>جرعات فائتة (آخر 30 يومًا)</span></div>
        </section>

        <section className="card" aria-label="الأسبوع">
          <h2>آخر 7 أيام</h2>
          <div className="bars mt" role="img" aria-label={week.map((w) => `${w.label} ${pctText(w.pct)}`).join('، ')}>
            {week.map((w) => (
              <div className="bar-col" key={w.d}>
                <span className="kbd-num">{w.pct < 0 ? '' : `${w.pct}%`}</span>
                <div className={`b${w.pct < 0 ? ' empty' : w.pct < 60 ? ' low' : ''}`} style={{ height: `${w.pct < 0 ? 4 : Math.max(6, w.pct)}%` }} />
                <span>{w.label}</span>
              </div>
            ))}
          </div>
        </section>

        {perMed.length > 0 && (
          <section className="card stack" aria-label="الالتزام لكل دواء">
            <h2>لكل دواء</h2>
            {perMed.map(({ m, a }) => (
              <div key={m.id}>
                <div className="row-between small"><b>{m.name}</b><span className="kbd-num">{pctText(a.pct)}</span></div>
                <div className="meter mt" style={{ marginTop: 6 }}><i style={{ width: `${Math.max(0, a.pct)}%`, background: a.pct < 60 ? 'var(--warn)' : undefined }} /></div>
              </div>
            ))}
          </section>
        )}

        <section ref={coachRef} className="card stack" aria-label="مدرب الالتزام">
          <div className="row"><Sparkles color="var(--primary)" aria-hidden /><h2>مدرب الالتزام الذكي</h2></div>
          {!aiOk ? <AiConsent compact /> : !coach ? (
            <>
              <p className="muted small">يحلل أوقاتك وأيامك ويعطيك نصائح عملية تناسبك، ويقترح تعديل أوقات التذكير إذا لاحظ أنك تنسى في وقت معين.</p>
              <button className="btn btn-soft btn-block" onClick={runCoach} disabled={coachBusy}>{coachBusy ? <Spinner small /> : <Sparkles />}حلّل التزامي</button>
            </>
          ) : (
            <>
              <p style={{ fontWeight: 600 }}>{coach.headline_ar}</p>
              {coach.tips.map((t, i) => (
                <div key={i} className="feature" style={{ gridTemplateColumns: '40px 1fr' }}>
                  <div className="ic" style={{ width: 40, height: 40, borderRadius: 12 }}><Lightbulb size={20} /></div>
                  <div><h3>{t.title_ar}</h3><p className="muted small">{t.body_ar}</p></div>
                </div>
              ))}
              {coach.time_changes.map((c, i) => {
                const med = meds.find((m) => m.id === c.med_id);
                return med ? (
                  <div key={i} className="action-card">
                    <p style={{ fontWeight: 600 }}><Clock size={18} style={{ verticalAlign: '-3px' }} /> اقتراح: تذكير {med.name} الساعة {formatTime(c.to)} بدلًا من {formatTime(c.from)}</p>
                    <p className="small muted mt">{c.reason_ar}</p>
                    <button className="btn btn-primary btn-sm mt" onClick={() => applyChange(c)}>طبّق التغيير</button>
                  </div>
                ) : null;
              })}
              <button className="btn btn-ghost btn-sm" onClick={runCoach} disabled={coachBusy}>{coachBusy ? <Spinner small /> : 'حلّل مرة أخرى'}</button>
            </>
          )}
        </section>

        <section ref={interRef} className="card stack" aria-label="فحص التداخلات">
          <div className="row"><ShieldAlert color="var(--primary)" aria-hidden /><h2>فحص تداخل الأدوية</h2></div>
          {!aiOk ? <AiConsent compact /> : (
            <>
              <p className="muted small">نفحص أدويتك الحالية معًا، ونعتمد أولًا على نشرات الأدوية الرسمية (FDA). وتقدر تضيف دواءً تفكر في أخذه لنفحصه معها.</p>
              <div className="field">
                <label htmlFor="cand">دواء جديد تفكر فيه (اختياري)</label>
                <input id="cand" className="input" value={candidate} onChange={(e) => setCandidate(e.target.value)} maxLength={80} placeholder="مثال: بروفين" />
              </div>
              <button className="btn btn-soft btn-block" onClick={() => runInter(candidate.trim())} disabled={interBusy || (active.length < 2 && !candidate.trim())}>
                {interBusy ? <><Spinner small />نفحص أدويتك… قد يستغرق حتى دقيقة</> : <><ShieldAlert />افحص التداخلات</>}
              </button>
              {active.length < 2 && !candidate.trim() && <p className="tiny muted">تحتاج دواءين على الأقل، أو اكتب دواءً جديدًا لفحصه مع دوائك.</p>}

              {inter && (
                <div className="stack" aria-live="polite">
                  {inter.pairs.length === 0 ? (
                    <div className="notice ok"><CheckCircle2 aria-hidden /><p>{inter.summary_ar || 'لم نجد تداخلات مهمة بين هذه الأدوية.'}</p></div>
                  ) : (
                    <>
                      {inter.summary_ar && <p style={{ fontWeight: 600 }}>{inter.summary_ar}</p>}
                      {inter.pairs.map((p, i) => {
                        const s = SEV[p.severity];
                        return (
                          <div key={i} className={`notice ${s.cls === 'info' ? '' : s.cls}`} style={{ flexDirection: 'column', gap: 6 }}>
                            <div className="row"><s.icon aria-hidden /><b>{p.a} + {p.b}</b><span className={`badge ${s.cls}`}>{s.label}</span></div>
                            <p>{p.summary_ar}</p>
                            <p><b>ماذا أفعل؟</b> {p.advice_ar}</p>
                            <p className="tiny" style={{ opacity: .8 }}>{p.source === 'fda_label' ? 'المصدر: نشرة الدواء الرسمية (FDA)' : 'المصدر: معلومات دوائية عامة'}</p>
                          </div>
                        );
                      })}
                    </>
                  )}
                  {(inter.spacing || []).map((sp, i) => {
                    const find = (n: string) => meds.find((m) => m.active && (m.name === n || n.includes(m.name) || m.name.includes(n)));
                    const A = find(sp.a), B = find(sp.b);
                    const exists = A && B && separations.some((r) => (r.med_a === A.id && r.med_b === B.id) || (r.med_a === B.id && r.med_b === A.id));
                    return (
                      <div key={'sp' + i} className="action-card">
                        <p style={{ fontWeight: 700 }}><Clock size={18} style={{ verticalAlign: '-3px' }} /> افصل بين {sp.a} و{sp.b}: {gapLabel(sp.minutes)} على الأقل</p>
                        <p className="small muted mt">{sp.reason_ar}</p>
                        {A && B && !exists && (
                          <button className="btn btn-primary btn-sm mt" onClick={() => addSeparation(A.id, B.id, sp.minutes, sp.reason_ar.slice(0, 200)).then(() => toast('أضفنا قاعدة الفصل، وسننبهك إذا تقاربت المواعيد ✓')).catch(() => toast('تعذّرت الإضافة'))}>
                            أضف التنبيه
                          </button>
                        )}
                        {exists && <p className="small mt" style={{ color: 'var(--ok)', fontWeight: 600 }}>✓ التنبيه مفعّل</p>}
                      </div>
                    );
                  })}
                  {inter.food_notes.map((f, i) => (
                    <div key={i} className="notice"><Utensils aria-hidden /><p><b>{f.med}:</b> {f.note_ar}</p></div>
                  ))}
                  <p className="tiny muted">فحصنا: {inter.checked.join('، ')}.{inter.sources.length > 0 && <> نشرات رسمية: <span dir="ltr">{inter.sources.join(', ')}</span>.</>}</p>
                  <div className="notice warn"><TriangleAlert aria-hidden /><p>هذه المعلومات للتوعية فقط، وليست تشخيصًا ولا نصيحة علاجية. <b>لا توقف أي دواء ولا تغيّر جرعته</b> قبل استشارة طبيبك أو الصيدلي. للاستشارات الصحية اتصل بوزارة الصحة على <a href="tel:937" style={{ color: 'inherit' }}>937</a>، وفي الطوارئ اتصل بالإسعاف على 997.</p></div>
                  <a className="tiny muted row" href="https://open.fda.gov/apis/drug/label/" target="_blank" rel="noopener noreferrer" style={{ gap: 4 }}><ExternalLink size={14} />عن مصدر البيانات</a>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
