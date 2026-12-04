import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bot, Camera, ShieldCheck, Type } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { NotifySetup } from '../components/NotifySetup';
import { TelegramLink } from '../components/TelegramLink';
import { Spinner, useToast } from '../components/ui';
import { clearLegacy, readLegacy } from '../lib/legacy';

const SCALES = [
  { v: 0, label: 'صغير' }, { v: 1, label: 'عادي' }, { v: 2, label: 'كبير' }, { v: 3, label: 'كبير جدًا' },
];

export function Onboarding() {
  const { profile, updateProfile } = useAuth();
  const { saveMed, now } = useData();
  const nav = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [name, setName] = useState((profile?.display_name || '').split(' ')[0] || '');
  const [aiOk, setAiOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const legacy = useMemo(() => readLegacy(now.date), [now.date]);
  const [importOld, setImportOld] = useState(true);
  const steps = 4;

  const finish = async () => {
    setBusy(true);
    try {
      await updateProfile({ display_name: name.trim().slice(0, 60) || null, onboarded: true, ai_consent_at: aiOk ? new Date().toISOString() : null });
      if (legacy.length && importOld) {
        for (const m of legacy) await saveMed(m);
        clearLegacy();
        toast(`نقلنا ${legacy.length} من أدويتك من النسخة القديمة ✓`);
      }
      nav('/today', { replace: true });
    } catch {
      toast('تعذر الحفظ، تأكد من الاتصال وحاول مرة أخرى.');
      setBusy(false);
    }
  };

  return (
    <main className="page no-nav">
      <div className="row-between" style={{ marginBottom: 24 }}>
        <div className="row" style={{ gap: 10 }}>
          <div className="step-dots" aria-hidden>{Array.from({ length: steps }, (_, i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
          <span className="small muted">الخطوة {step + 1} من {steps}</span>
        </div>
        {step > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setStep(step - 1)}>رجوع</button>}
      </div>

      {step === 0 && (
        <div className="stack-lg">
          <img src="/icons/icon-192.png" alt="" width="72" height="72" style={{ borderRadius: 20 }} />
          <h1>أهلًا بك في دوائي</h1>
          <p className="muted">خلنا نجهّز التطبيق لك في أقل من دقيقة.</p>
          <div className="field">
            <label htmlFor="nm">وش نناديك؟</label>
            <input id="nm" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="اسمك الأول" />
          </div>
          <button className="btn btn-primary btn-block" onClick={() => setStep(1)}>التالي <ArrowLeft /></button>
        </div>
      )}

      {step === 1 && (
        <div className="stack-lg">
          <div className="row"><Type aria-hidden /><h1>حجم الخط</h1></div>
          <p className="muted">اختر الحجم المريح لعينيك. تقدر تغيّره لاحقًا من الإعدادات.</p>
          <div className="chips" role="radiogroup" aria-label="حجم الخط">
            {SCALES.map((s) => (
              <button key={s.v} role="radio" aria-checked={profile?.text_scale === s.v} className={`chip${profile?.text_scale === s.v ? ' on' : ''}`} onClick={() => updateProfile({ text_scale: s.v })}>{s.label}</button>
            ))}
          </div>
          <div className="scale-preview">
            <p className="dose-name">بنادول 500 ملغ</p>
            <p className="muted">حبة واحدة · بعد الأكل · 9:00 ص</p>
          </div>
          <div className="row-between card flat">
            <div><h3>تباين عالٍ</h3><p className="muted small">ألوان أوضح وخطوط أغمق</p></div>
            <button type="button" role="switch" aria-label="تباين عالٍ" aria-checked={!!profile?.high_contrast} className="switch" onClick={() => updateProfile({ high_contrast: !profile?.high_contrast })} />
          </div>
          <button className="btn btn-primary btn-block" onClick={() => setStep(2)}>التالي <ArrowLeft /></button>
        </div>
      )}

      {step === 2 && (
        <div className="stack-lg">
          <h1>التذكيرات</h1>
          <p className="muted">أهم ميزة في دوائي: تنبيه في وقت كل جرعة حتى لو كان التطبيق مقفلًا.</p>
          <NotifySetup />
          <div className="card flat"><TelegramLink /></div>
          <button className="btn btn-secondary btn-block" onClick={() => setStep(3)}>التالي، وتقدر تفعّلها لاحقًا <ArrowLeft /></button>
        </div>
      )}

      {step === 3 && (
        <div className="stack-lg">
          <h1>المساعد الذكي</h1>
          <div className="stack">
            <div className="feature"><div className="ic"><Camera aria-hidden /></div><p className="small">قراءة صور علب الأدوية والوصفات لتعبئة البيانات تلقائيًا.</p></div>
            <div className="feature"><div className="ic"><Bot aria-hidden /></div><p className="small">مساعد تكلّمه بالعربي لتنظيم أدويتك، وتحليل التزامك، وفحص التداخلات.</p></div>
            <div className="feature"><div className="ic"><ShieldCheck aria-hidden /></div>
              <p className="small">لتشغيل هذه المزايا نرسل الصورة أو السؤال وقائمة أدويتك إلى خدمة Google Gemini لمعالجتها لحظيًا. لا نرسل اسمك أو بريدك، ولا نحفظ الصور إلا إذا اخترت إرفاقها بالدواء. قد تستخدم Google المحتوى لتحسين خدماتها.</p></div>
          </div>
          <label className="row card flat" style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={aiOk} onChange={(e) => setAiOk(e.target.checked)} style={{ width: 26, height: 26, accentColor: 'var(--primary)' }} />
            <span>أوافق على استخدام المزايا الذكية بهذه الطريقة</span>
          </label>
          <p className="tiny muted">تقدر تستخدم التذكيرات والجدول بدون المزايا الذكية، وتغيّر قرارك من الإعدادات.</p>
          {legacy.length > 0 && (
            <label className="row card tint" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={importOld} onChange={(e) => setImportOld(e.target.checked)} style={{ width: 26, height: 26, accentColor: 'var(--primary)' }} />
              <span>وجدنا أدوية من النسخة القديمة على هذا الجهاز (عددها {legacy.length}). انقلها إلى حسابي</span>
            </label>
          )}
          <button className="btn btn-primary btn-block" onClick={finish} disabled={busy}>{busy ? <Spinner small /> : 'ابدأ استخدام دوائي'}</button>
          <p className="tiny muted center">بالمتابعة توافق على <a href="/terms" target="_blank" rel="noopener">الشروط</a> و<a href="/privacy" target="_blank" rel="noopener">سياسة الخصوصية</a>.</p>
        </div>
      )}
    </main>
  );
}
