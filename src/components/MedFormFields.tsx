import { Plus, X } from 'lucide-react';
import type { MedColor, MedForm, WithFood } from '../lib/types';
import { ANCHOR_LABEL, INTERVAL_OPTIONS, intervalLabel, formatTime, COLORS, COLOR_LABEL, DAY_SHORT, FOOD_LABEL, FORM_LABEL, presetTimes } from '../lib/labels';
import { ANCHORS, anchorTime, type Anchor, type Routine } from '../../shared/schedule';
import { FormIcon } from './ui';

export interface FormState {
  name: string;
  generic_name: string;
  strength: string;
  form: MedForm;
  dose_amount: string;
  times: string[];
  anchors: string[];
  scheduleType: 'fixed' | 'interval';
  intervalHours: string;
  /** datetime-local value (browser time) of the first dose; '' = not set */
  firstDose: string;
  totalDoses: string;
  everyDay: boolean;
  days: number[];
  ongoing: boolean;
  duration: string;
  start_date: string;
  with_food: WithFood;
  color: MedColor;
  notes: string;
}

/** Date → value for <input type="datetime-local"> in the browser's time. */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** Next occurrence of HH:MM (today if still ahead, else tomorrow). */
export function nextLocal(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(); d.setSeconds(0, 0); d.setHours(h, m);
  if (d.getTime() < Date.now() - 60_000) d.setDate(d.getDate() + 1);
  return toLocalInput(d);
}
function firstDoseHint(v: string, hours: number) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const past = d.getTime() <= Date.now() + 60_000;
  const next = new Date(d.getTime() + hours * 3600_000);
  const fmt = (x: Date) => `${x.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long' })} ${formatTime(`${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`)}`;
  return past ? `سنسجّلها كأول جرعة مأخوذة، والجرعة التالية ${fmt(next)}.` : `نذكّرك بأول جرعة ${fmt(d)}، ثم كل جرعة بعد ${hours} ساعة من التي قبلها.`;
}

export function MedFormFields({ f, set, errors, routine, started }: { f: FormState; set: (p: Partial<FormState>) => void; errors: Record<string, string>; routine?: Partial<Routine>; started?: boolean }) {
  const anchors = f.times.map((_, i) => f.anchors[i] || '');
  // typing a clock time unties it from the routine
  const setTime = (i: number, v: string) => set({ times: f.times.map((t, j) => (j === i ? v : t)), anchors: anchors.map((a, j) => (j === i ? '' : a)) });
  const setAnchor = (i: number, a: string) => set({
    anchors: anchors.map((x, j) => (j === i ? a : x)),
    times: f.times.map((t, j) => (j === i && a ? anchorTime(a as Anchor, routine) || t : t)),
  });
  const addWith = (a: Anchor) => { const t = anchorTime(a, routine); if (t && f.times.length < 8) set({ times: [...f.times, t], anchors: [...anchors, a] }); };
  return (
    <div className="stack-lg">
      <div className="field">
        <label htmlFor="name">اسم الدواء *</label>
        <input id="name" className={`input${errors.name ? ' invalid' : ''}`} value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} placeholder="مثال: بنادول" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-err' : undefined} />
        {errors.name && <span className="error-text" id="name-err">{errors.name}</span>}
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor="strength">التركيز (مثل 500 ملغ)</label>
          <input id="strength" className="input" value={f.strength} onChange={(e) => set({ strength: e.target.value })} maxLength={40} placeholder="500 ملغ" />
        </div>
        <div className="field">
          <label htmlFor="dose">الجرعة (مثل حبة واحدة)</label>
          <input id="dose" className="input" value={f.dose_amount} onChange={(e) => set({ dose_amount: e.target.value })} maxLength={60} placeholder="حبة واحدة" />
        </div>
      </div>

      <div className="field">
        <span className="label">نوع الدواء</span>
        <div className="chips">
          {(Object.keys(FORM_LABEL) as MedForm[]).map((k) => (
            <button type="button" key={k} className="chip" aria-pressed={f.form === k} onClick={() => set({ form: k })}><FormIcon form={k} />{FORM_LABEL[k]}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">طريقة المواعيد</span>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={f.scheduleType === 'fixed'} onClick={() => set({ scheduleType: 'fixed' })}>أوقات ثابتة كل يوم</button>
          <button type="button" className="chip" aria-pressed={f.scheduleType === 'interval'} onClick={() => set({ scheduleType: 'interval', intervalHours: f.intervalHours || '24' })}>كل عدد ساعات من آخر جرعة</button>
        </div>
        {f.scheduleType === 'interval' && (
          <div className="stack">
            <p className="hint">مثال: 4 حبات، كل حبة بعد 24 ساعة من التي قبلها. الجرعة التالية تُحسب من الوقت الذي أخذت فيه الجرعة السابقة فعلًا، حتى لو تأخرت.</p>
            <div className="chips" role="group" aria-label="المدة بين الجرعات">
              {INTERVAL_OPTIONS.map((h) => (
                <button type="button" key={h} className="chip" aria-pressed={Number(f.intervalHours) === h} onClick={() => set({ intervalHours: String(h) })}>{intervalLabel(h)}</button>
              ))}
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="ih">أو اكتب عدد الساعات</label>
                <input id="ih" className={`input${errors.interval ? ' invalid' : ''}`} inputMode="numeric" value={f.intervalHours} onChange={(e) => set({ intervalHours: e.target.value.replace(/[^\d٠-٩]/g, '').slice(0, 3) })} />
              </div>
              <div className="field">
                <label htmlFor="td">عدد الجرعات (اتركه فارغًا إذا مستمر)</label>
                <input id="td" className={`input${errors.total ? ' invalid' : ''}`} inputMode="numeric" value={f.totalDoses} onChange={(e) => set({ totalDoses: e.target.value.replace(/[^\d٠-٩]/g, '').slice(0, 3) })} placeholder="مثال: 4" />
              </div>
            </div>
            {(errors.interval || errors.total) && <span className="error-text">{errors.interval || errors.total}</span>}
            {!started && <div className="field" id="first-dose">
              <label htmlFor="fd">متى أول جرعة؟ *</label>
              <div className="chips">
                {(['after_breakfast', 'after_lunch', 'after_dinner', 'bedtime'] as Anchor[]).map((a) => {
                  const t = anchorTime(a, routine);
                  return t ? <button type="button" key={a} className="chip" aria-pressed={f.firstDose === nextLocal(t)} onClick={() => set({ firstDose: nextLocal(t) })}>{ANCHOR_LABEL[a]} ({formatTime(t)})</button> : null;
                })}
                <button type="button" className="chip" onClick={() => set({ firstDose: toLocalInput(new Date()) })}>أخذتها الآن</button>
              </div>
              <input id="fd" type="datetime-local" className={`input${errors.firstDose ? ' invalid' : ''}`} value={f.firstDose} onChange={(e) => set({ firstDose: e.target.value })} aria-label="موعد أول جرعة" />
              {f.firstDose && <span className="hint">{firstDoseHint(f.firstDose, Number(f.intervalHours) || 24)}</span>}
              {errors.firstDose && <span className="error-text">{errors.firstDose}</span>}
            </div>}
          </div>
        )}
      </div>

      {f.scheduleType === 'fixed' && (<>
      <div className="field" id="times-field">
        <span className="label">كم مرة في اليوم؟</span>
        <div className="chips">
          {[1, 2, 3, 4].map((n) => (
            <button type="button" key={n} className="chip" aria-pressed={f.times.length === n} onClick={() => set({ times: presetTimes(n), anchors: [] })}>
              {n === 1 ? 'مرة' : n === 2 ? 'مرتين' : `${n} مرات`}
            </button>
          ))}
        </div>
        <span className="hint">لكل وقت: اختر ساعة محددة، أو اربطه بروتينك (مثل «قبل النوم») فيتغير تلقائيًا إذا غيّرت روتينك من الإعدادات.</span>
        <div className="time-grid">
          {f.times.map((t, i) => (
            <div className="time-item stack" style={{ gap: 6 }} key={i}>
              <input type="time" className="input" value={t} onChange={(e) => setTime(i, e.target.value)} aria-label={`وقت الجرعة ${i + 1}`} required />
              <select className="select" value={anchors[i]} onChange={(e) => setAnchor(i, e.target.value)} aria-label={`ربط الجرعة ${i + 1} بالروتين`} style={{ minHeight: 48, padding: '8px 12px' }}>
                <option value="">ساعة محددة</option>
                {ANCHORS.map((a) => <option key={a} value={a}>{ANCHOR_LABEL[a]}</option>)}
              </select>
              {f.times.length > 1 && <button type="button" className="remove" onClick={() => set({ times: f.times.filter((_, j) => j !== i), anchors: anchors.filter((_, j) => j !== i) })} aria-label={`حذف الوقت ${i + 1}`}><X /></button>}
            </div>
          ))}
          {f.times.length < 8 && <button type="button" className="btn btn-secondary" onClick={() => set({ times: [...f.times, '12:00'], anchors: [...anchors, ''] })}><Plus />أضف وقتًا</button>}
        </div>
        {f.times.length < 8 && (
          <div className="chips">
            <span className="hint" style={{ alignSelf: 'center' }}>إضافة سريعة:</span>
            {(['before_breakfast', 'after_breakfast', 'bedtime'] as Anchor[]).map((a) => (
              <button type="button" key={a} className="chip" onClick={() => addWith(a)}><Plus />{ANCHOR_LABEL[a]}</button>
            ))}
          </div>
        )}
        {errors.times && <span className="error-text">{errors.times}</span>}
      </div>

      <div className="field" id="days-field">
        <span className="label">الأيام</span>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={f.everyDay} onClick={() => set({ everyDay: true })}>كل يوم</button>
          <button type="button" className="chip" aria-pressed={!f.everyDay} onClick={() => set({ everyDay: false, days: f.days.length ? f.days : [0, 1, 2, 3, 4, 5, 6] })}>أيام محددة</button>
        </div>
        {!f.everyDay && (
          <div className="chips">
            {DAY_SHORT.map((d, i) => (
              <button type="button" key={d} className="chip" aria-pressed={f.days.includes(i)} onClick={() => set({ days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })}>{d}</button>
            ))}
          </div>
        )}
        {errors.days && <span className="error-text">{errors.days}</span>}
      </div>

      <div className="field">
        <span className="label">مدة العلاج</span>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={f.ongoing} onClick={() => set({ ongoing: true })}>مستمر</button>
          <button type="button" className="chip" aria-pressed={!f.ongoing} onClick={() => set({ ongoing: false, duration: f.duration || '7' })}>عدد أيام محدد</button>
        </div>
        <div className="field-row">
          {!f.ongoing && (
            <div className="field">
              <label htmlFor="dur">عدد الأيام</label>
              <input id="dur" className={`input${errors.duration ? ' invalid' : ''}`} inputMode="numeric" value={f.duration} onChange={(e) => set({ duration: e.target.value.replace(/[^\d٠-٩]/g, '').slice(0, 3) })} />
            </div>
          )}
          <div className="field">
            <label htmlFor="start">يبدأ من</label>
            <input id="start" type="date" className="input" value={f.start_date} onChange={(e) => set({ start_date: e.target.value })} />
          </div>
        </div>
        {errors.duration && <span className="error-text">{errors.duration}</span>}
      </div>

      </>)}

      <div className="field">
        <span className="label">قبل الأكل أو بعده؟</span>
        <div className="chips">
          {(Object.keys(FOOD_LABEL) as WithFood[]).map((k) => (
            <button type="button" key={k} className="chip" aria-pressed={f.with_food === k} onClick={() => set({ with_food: k })}>{FOOD_LABEL[k]}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">لون مميز (يساعدك على التفريق بين الأدوية)</span>
        <div className="chips">
          {COLORS.map((c) => (
            <button type="button" key={c} className={`chip c-${c}`} aria-pressed={f.color === c} aria-label={COLOR_LABEL[c]} onClick={() => set({ color: c })} style={{ width: 48, padding: 0, justifyContent: 'center', background: f.color === c ? 'var(--c)' : 'var(--cs)', borderColor: 'var(--c)' }}>
              {f.color === c ? '✓' : ''}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="notes">ملاحظات (اختياري)</label>
        <textarea id="notes" className="textarea" value={f.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={300} placeholder="مثال: لا تأخذه مع الحليب" />
      </div>

      <details>
        <summary className="muted small" style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>المادة الفعالة (تساعد في فحص التداخلات)</summary>
        <input className="input mt" value={f.generic_name} onChange={(e) => set({ generic_name: e.target.value })} maxLength={120} placeholder="paracetamol" dir="ltr" aria-label="المادة الفعالة" />
      </details>
    </div>
  );
}
