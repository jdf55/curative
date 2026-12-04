import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { api, ApiError } from '../lib/api';
import { errorText } from '../lib/labels';
import { ConfirmSheet, Spinner, useToast } from './ui';

/** Link a Telegram chat as an extra reminder channel (works on any phone, no app install needed). */
export function TelegramLink() {
  const toast = useToast();
  const [link, setLink] = useState<{ username: string | null } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const poll = useRef<number>();

  const load = useCallback(async () => {
    const { data } = await supabase.from('telegram_links').select('username').maybeSingle();
    setLink(data ?? null);
    return !!data;
  }, []);

  useEffect(() => { load(); return () => window.clearInterval(poll.current); }, [load]);

  const start = async () => {
    setBusy(true);
    try {
      const r = await api<{ url: string }>('telegram/link', { action: 'start' });
      window.open(r.url, '_blank', 'noopener');
      setWaiting(true);
      let n = 0;
      window.clearInterval(poll.current);
      poll.current = window.setInterval(async () => {
        n++;
        if (await load()) { window.clearInterval(poll.current); setWaiting(false); toast('تم ربط تيليجرام ✓'); }
        else if (n > 60) { window.clearInterval(poll.current); setWaiting(false); }
      }, 3000);
    } catch (e) {
      toast(e instanceof ApiError && e.code === 'telegram_not_configured' ? 'الربط مع تيليجرام غير متاح حاليًا.' : errorText(e instanceof ApiError ? e.code : ''));
    } finally { setBusy(false); }
  };

  const unlink = async () => {
    setBusy(true);
    try { await api('telegram/link', { action: 'unlink' }); setLink(null); toast('ألغينا ربط تيليجرام'); }
    catch { toast('تعذّر الإلغاء، حاول مرة أخرى.'); }
    finally { setBusy(false); setConfirm(false); }
  };

  if (link === undefined) return <div className="center"><Spinner small /></div>;

  return (
    <div className="stack">
      <div className="row"><Send aria-hidden color="#229ED9" /><h3>التذكير عبر تيليجرام</h3></div>
      {link ? (
        <>
          <div className="notice ok"><CheckCircle2 aria-hidden /><p>مربوط{link.username ? ` بحساب @${link.username}` : ''}. تصلك التذكيرات في تيليجرام مع زر «أخذته».</p></div>
          <button className="btn btn-secondary btn-block" onClick={() => setConfirm(true)} disabled={busy}>إلغاء الربط</button>
        </>
      ) : (
        <>
          <p className="muted small">مناسب للآيفون وكبار السن: تصلك التذكيرات في تيليجرام بدون أي إعداد، وتسجّل «أخذته» من الرسالة مباشرة.</p>
          <button className="btn btn-block" style={{ background: '#229ED9', color: '#fff' }} onClick={start} disabled={busy || waiting}>
            {busy ? <Spinner small /> : <Send />}{waiting ? 'بانتظار الضغط على «Start» في تيليجرام…' : 'اربط تيليجرام'}
          </button>
          {waiting && <p className="tiny muted">إذا لم يفتح تيليجرام، تأكد أن التطبيق مثبت على جوالك ثم اضغط الزر مرة أخرى.</p>}
        </>
      )}
      <ConfirmSheet open={confirm} onClose={() => setConfirm(false)} title="إلغاء ربط تيليجرام؟" confirmLabel="نعم، ألغِ الربط" busy={busy} onConfirm={unlink}
        body="لن تصلك التذكيرات في تيليجرام بعد الآن. تبقى تذكيرات التطبيق كما هي." />
    </div>
  );
}
