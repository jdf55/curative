import { Plus, X } from 'lucide-react';
import type { MedColor, MedForm, WithFood } from '../lib/types';
import { COLORS, COLOR_LABEL, DAY_SHORT, FOOD_LABEL, FORM_LABEL, presetTimes } from '../lib/labels';
import { FormIcon } from './ui';

export interface FormState {
  name: string;
  generic_name: string;
  strength: string;
  form: MedForm;
  dose_amount: string;
  times: string[];
  everyDay: boolean;
  days: number[];
  ongoing: boolean;
  duration: string;
  start_date: string;
  with_food: WithFood;
  color: MedColor;
  notes: string;
}

export function MedFormFields({ f, set, errors }: { f: FormState; set: (p: Partial<FormState>) => void; errors: Record<string, string> }) {
  const setTime = (i: number, v: string) => set({ times: f.times.map((t, j) => (j === i ? v : t)) });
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

      <div className="field" id="times-field">
        <span className="label">كم مرة في اليوم؟</span>
        <div className="chips">
          {[1, 2, 3, 4].map((n) => (
            <button type="button" key={n} className="chip" aria-pressed={f.times.length === n} onClick={() => set({ times: presetTimes(n) })}>
              {n === 1 ? 'مرة' : n === 2 ? 'مرتين' : `${n} مرات`}
            </button>
          ))}
        </div>
        <span className="hint">أوقات التذكير (اضغط على الوقت لتغييره):</span>
        <div className="time-grid">
          {f.times.map((t, i) => (
            <div className="time-item" key={i}>
              <input type="time" className="input" value={t} onChange={(e) => setTime(i, e.target.value)} aria-label={`وقت الجرعة ${i + 1}`} required />
              {f.times.length > 1 && <button type="button" className="remove" onClick={() => set({ times: f.times.filter((_, j) => j !== i) })} aria-label={`حذف الوقت ${i + 1}`}><X /></button>}
            </div>
          ))}
          {f.times.length < 8 && <button type="button" className="btn btn-secondary" onClick={() => set({ times: [...f.times, '12:00'] })}><Plus />أضف وقتًا</button>}
        </div>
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
