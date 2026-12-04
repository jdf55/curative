import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Code2, Sun, Bell, Download, FileText, LogOut, Moon, ShieldCheck, Sparkles, Trash2, Type, User, Clock, Upload, Contrast } from 'lucide-react';
import { useAuth } from '../state/auth';
import { useData } from '../state/data';
import { NotifySetup } from '../components/NotifySetup';
import { TelegramLink } from '../components/TelegramLink';
import { RoutineCard } from '../components/RoutineCard';
import { ConfirmSheet, Sheet, Switch, useToast } from '../components/ui';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import { clearLegacy, readLegacy } from '../lib/legacy';

const SCALES = [{ v: 0, label: 'صغير' }, { v: 1, label: 'عادي' }, { v: 2, label: 'كبير' }, { v: 3, label: 'كبير جدًا' }];

export function Settings() {
  const { profile, session, updateProfile, signOut, avatarUrl } = useAuth();
  const { meds, logs, saveMed, now } = useData();
  const toast = useToast();
  const [nameOpen, setNameOpen] = useState(false);
  const [name, setName] = useState(profile?.display_name || '');
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState('');
  const [busy, setBusy] = useState(false);
  const legacy = useMemo(() => readLegacy(now.date), [now.date]);
  if (!profile) return null;

  const save = async (p: Parameters<typeof updateProfile>[0], msg = 'حفظنا التغيير ✓') => {
    try { await updateProfile(p); toast(msg); } catch { toast('تعذر الحفظ'); }
  };

  const exportData = async () => {
    // full history, not just what the app keeps loaded
    const all: unknown[] = [];
    for (let from = 0; from < 100_000; from += 1000) {
      const { data: page, error } = await supabase.from('dose_logs').select('medication_id,scheduled_date,scheduled_time,status,logged_at').order('id').range(from, from + 999);
      if (error) { toast('تعذر تجهيز النسخة'); return; }
      all.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
    const data = { exported_at: new Date().toISOString(), profile, medications: meds.map(({ skip_before: _s, ...m }) => m), dose_logs: all.length ? all : logs };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dawai-${now.date}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importLegacy = async () => {
    setBusy(true);
    try { for (const m of legacy) await saveMed(m); clearLegacy(); toast(`نقلنا أدويتك من النسخة القديمة (${legacy.length}) ✓`); }
    catch { toast('تعذر النقل'); } finally { setBusy(false); }
  };

  const deleteAccount = async () => {
    setBusy(true);
    try {
      await api('account/delete', { confirm: 'DELETE' });
      localStorage.clear(); sessionStorage.clear();
      await supabase.auth.signOut();
      window.location.assign('/');
    } catch { toast('تعذر حذف الحساب. حاول مرة أخرى.'); setBusy(false); }
  };

  return (
    <main className="page">
      <header className="topbar"><h1>الإعدادات</h1></header>
      <div className="stack-lg">
        <section className="card row" style={{ gap: 14 }}>
          {avatarUrl ? <img className="avatar" src={avatarUrl} alt="" referrerPolicy="no-referrer" /> : <div className="avatar"><User /></div>}
          <div className="grow"><h3>{profile.display_name || 'بدون اسم'}</h3><p className="muted small" dir="ltr" style={{ textAlign: 'right' }}>{session?.user.email}</p></div>
          <button className="btn btn-secondary btn-sm" onClick={() => { setName(profile.display_name || ''); setNameOpen(true); }}>تعديل</button>
        </section>

        <h2 className="section-title"><Type size={18} style={{ verticalAlign: '-3px' }} /> القراءة والمظهر</h2>
        <section className="card stack">
          <span className="label" style={{ fontWeight: 600 }}>حجم الخط</span>
          <div className="chips" role="radiogroup" aria-label="حجم الخط">
            {SCALES.map((s) => <button key={s.v} role="radio" aria-checked={profile.text_scale === s.v} className={`chip${profile.text_scale === s.v ? ' on' : ''}`} onClick={() => save({ text_scale: s.v })}>{s.label}</button>)}
          </div>
          <hr className="sep" />
          <div className="row-between"><span className="row"><Contrast size={22} />تباين عالٍ</span><Switch label="تباين عالٍ" checked={profile.high_contrast} onChange={(v) => save({ high_contrast: v })} /></div>
          <hr className="sep" />
          <span className="row" style={{ fontWeight: 600 }}><Moon size={22} />المظهر</span>
          <div className="chips">
            {([['system', 'حسب الجهاز'], ['light', 'فاتح'], ['dark', 'داكن']] as const).map(([v, l]) => (
              <button key={v} className="chip" aria-pressed={profile.theme === v} onClick={() => save({ theme: v })}>{l}</button>
            ))}
          </div>
        </section>

        <h2 className="section-title"><Sun size={18} style={{ verticalAlign: '-3px' }} /> روتيني اليومي</h2>
        <section className="card"><RoutineCard /></section>

        <h2 className="section-title"><Bell size={18} style={{ verticalAlign: '-3px' }} /> التذكيرات</h2>
        <section className="card stack">
          <NotifySetup compact />
          <hr className="sep" />
          <TelegramLink />
          <hr className="sep" />
          <span className="row" style={{ fontWeight: 600 }}><Clock size={22} />تذكير ثانٍ إذا لم أسجل الجرعة بعد</span>
          <div className="chips">
            {[[0, 'لا أريد'], [15, 'بعد 15 دقيقة'], [30, 'بعد 30 دقيقة'], [60, 'بعد ساعة']].map(([v, l]) => (
              <button key={v} className="chip" aria-pressed={profile.followup_minutes === v} onClick={() => save({ followup_minutes: v as number })}>{l}</button>
            ))}
          </div>
          <hr className="sep" />
          <div className="row-between"><div><h3>إخفاء اسم الدواء في الإشعار</h3><p className="muted small">يظهر في الإشعار «حان وقت دوائك» بدل اسم الدواء</p></div>
            <Switch label="إخفاء اسم الدواء في الإشعار" checked={!!profile.private_notifications} onChange={(v) => save({ private_notifications: v })} /></div>
          <p className="tiny muted">المنطقة الزمنية: <span dir="ltr">{profile.timezone}</span>
            {Intl.DateTimeFormat().resolvedOptions().timeZone !== profile.timezone && (
              <button className="btn btn-ghost btn-sm" onClick={() => save({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })}>استخدم منطقة هذا الجهاز</button>
            )}
          </p>
        </section>

        <h2 className="section-title"><Sparkles size={18} style={{ verticalAlign: '-3px' }} /> المزايا الذكية</h2>
        <section className="card stack">
          <div className="row-between">
            <div><h3>تفعيل المساعد وقراءة الصور</h3><p className="muted small">يعتمد على Google Gemini</p></div>
            <Switch label="تفعيل المزايا الذكية" checked={!!profile.ai_consent_at} onChange={(v) => save({ ai_consent_at: v ? new Date().toISOString() : null }, v ? 'فعّلنا المزايا الذكية ✓' : 'أوقفنا المزايا الذكية')} />
          </div>
        </section>

        <h2 className="section-title"><ShieldCheck size={18} style={{ verticalAlign: '-3px' }} /> بياناتي وخصوصيتي</h2>
        <div className="list">
          <button className="list-item" onClick={exportData}><Download />تنزيل نسخة من بياناتي</button>
          {legacy.length > 0 && <button className="list-item" onClick={importLegacy} disabled={busy}><Upload />نقل أدوية النسخة القديمة (عددها {legacy.length})</button>}
          <Link className="list-item" to="/privacy"><ShieldCheck />سياسة الخصوصية</Link>
          <Link className="list-item" to="/terms"><FileText />شروط الاستخدام</Link>
          <a className="list-item" href="https://github.com/jdf55/dawai" target="_blank" rel="noopener noreferrer"><Code2 />الكود مفتوح المصدر (AGPL-3.0)</a>
        </div>

        <div className="stack">
          <button className="btn btn-secondary btn-block" onClick={signOut}><LogOut />تسجيل الخروج</button>
          <button className="btn btn-danger btn-block" onClick={() => { setDelText(''); setDelOpen(true); }}><Trash2 />حذف حسابي وكل بياناتي</button>
        </div>
        <p className="tiny muted center">دوائي · الإصدار 2.0</p>
      </div>

      <Sheet open={nameOpen} onClose={() => setNameOpen(false)} title="الاسم">
        <div className="stack">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="الاسم" />
          <button className="btn btn-primary btn-block" onClick={async () => { await save({ display_name: name.trim() || null }); setNameOpen(false); }}>حفظ</button>
        </div>
      </Sheet>

      <ConfirmSheet open={delOpen} onClose={() => setDelOpen(false)} title="حذف الحساب نهائيًا" danger busy={busy} disabled={delText.trim() !== 'حذف'} confirmLabel="احذف حسابي الآن" onConfirm={deleteAccount}
        body={<div className="stack"><p>سيُحذف حسابك وكل أدويتك وسجل جرعاتك وصورك <b>نهائيًا</b>، ولا يمكن استرجاعها. ننصحك بتنزيل نسخة من بياناتك أولًا.</p>
          <label className="field"><span>للتأكيد اكتب كلمة: <b>حذف</b></span><input className="input" value={delText} onChange={(e) => setDelText(e.target.value)} /></label></div>} />
    </main>
  );
}
