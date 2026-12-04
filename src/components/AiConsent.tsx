import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../state/auth';
import { Link } from 'react-router-dom';

/** Inline consent card shown before any AI feature is used. */
export function AiConsent({ compact }: { compact?: boolean }) {
  const { updateProfile } = useAuth();
  return (
    <div className="card tint stack">
      <div className="row"><ShieldCheck aria-hidden /><h3>تفعيل المزايا الذكية</h3></div>
      <p className="small">لتشغيل هذه الميزة نرسل الصورة أو السؤال وقائمة أدويتك (بدون اسمك أو بريدك) إلى خدمة Google Gemini لمعالجتها لحظيًا. قد تستخدم Google المحتوى لتحسين خدماتها.{!compact && <> التفاصيل في <Link to="/privacy">سياسة الخصوصية</Link>.</>}</p>
      <button className="btn btn-primary btn-block" onClick={() => updateProfile({ ai_consent_at: new Date().toISOString() })}>أوافق، فعّلها</button>
    </div>
  );
}
