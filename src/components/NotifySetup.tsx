import { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Share, SquarePlus, Smartphone } from 'lucide-react';
import { currentSubscription, enablePush, isIOS, isStandalone, pushSupported } from '../lib/push';
import { api, ApiError } from '../lib/api';
import { errorText } from '../lib/labels';
import { Spinner, useToast } from './ui';

/** Turns on push reminders, with step-by-step install help for iPhone. */
export function NotifySetup({ compact }: { compact?: boolean }) {
  const toast = useToast();
  const [state, setState] = useState<'checking' | 'on' | 'off' | 'denied' | 'needs_install' | 'unsupported'>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (!pushSupported()) return setState(isIOS() && !isStandalone() ? 'needs_install' : 'unsupported');
      if (Notification.permission === 'denied') return setState('denied');
      setState((await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off');
    })();
  }, []);

  const enable = async () => {
    setBusy(true);
    const r = await enablePush();
    setBusy(false);
    if (r === 'ok') { setState('on'); toast('تم تفعيل التذكيرات ✓'); }
    else if (r === 'denied') setState('denied');
    else if (r === 'needs_install') setState('needs_install');
    else if (r === 'unsupported') setState('unsupported');
    else toast('تعذر تفعيل التذكيرات. حاول مرة أخرى.');
  };

  const test = async () => {
    setBusy(true);
    try { await api('push/test'); toast('أرسلنا تنبيهًا تجريبيًا. تفقّد جوالك.'); }
    catch (e) { toast(errorText(e instanceof ApiError ? e.code : '')); }
    finally { setBusy(false); }
  };

  if (state === 'checking') return <div className="center"><Spinner /></div>;

  if (state === 'needs_install') {
    return (
      <div className="card tint stack">
        <div className="row"><Smartphone aria-hidden /><h3>خطوة مهمة لمستخدمي الآيفون</h3></div>
        <p className="small">حتى تصلك التنبيهات على الآيفون، أضف دوائي إلى الشاشة الرئيسية ثم افتحه من الأيقونة:</p>
        <ol className="small" style={{ margin: 0, paddingInlineStart: 22, lineHeight: 2 }}>
          <li>اضغط زر المشاركة <Share size={18} style={{ verticalAlign: '-3px' }} /> أسفل متصفح سفاري.</li>
          <li>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> <SquarePlus size={18} style={{ verticalAlign: '-3px' }} />.</li>
          <li>افتح دوائي من أيقونته الجديدة، ثم فعّل التذكيرات.</li>
        </ol>
      </div>
    );
  }
  if (state === 'unsupported') {
    return <div className="notice warn"><BellRing aria-hidden /><p>هذا المتصفح لا يدعم التنبيهات. جرّب Chrome على أندرويد أو سفاري على آيفون (iOS 16.4 أو أحدث).</p></div>;
  }
  if (state === 'denied') {
    return (
      <div className="notice warn"><BellRing aria-hidden />
        <p>الإشعارات موقوفة لهذا الموقع. افتح إعدادات المتصفح ← إعدادات الموقع ← الإشعارات، واسمح لـ «دوائي»، ثم ارجع لهذه الصفحة.</p>
      </div>
    );
  }
  if (state === 'on') {
    return (
      <div className="stack">
        <div className="notice ok"><CheckCircle2 aria-hidden /><p>التذكيرات مفعّلة على هذا الجهاز.</p></div>
        <button className="btn btn-secondary btn-block" onClick={test} disabled={busy}>{busy ? <Spinner small /> : <BellRing />}أرسل تنبيهًا تجريبيًا</button>
      </div>
    );
  }
  return (
    <div className="stack">
      {!compact && <p className="muted small">نرسل لك تنبيهًا في موعد كل جرعة، وتذكيرًا ثانيًا إذا لم تسجلها.</p>}
      <button className="btn btn-primary btn-block" onClick={enable} disabled={busy}>{busy ? <Spinner small /> : <BellRing />}فعّل التذكيرات</button>
    </div>
  );
}
