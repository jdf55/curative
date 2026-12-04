import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Camera, Bot, ShieldCheck, TriangleAlert, HeartHandshake, Lock } from 'lucide-react';
import { useAuth } from '../state/auth';
import { Spinner } from '../components/ui';

export function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" width="24" height="24" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.5z" />
    </svg>
  );
}

const FEATURES = [
  { icon: BellRing, title: 'تذكير في الموعد حتى لو كان التطبيق مقفلًا', text: 'تنبيه على جوالك في موعد كل جرعة، وتذكير ثانٍ إذا نسيت. وعلى أندرويد تقدر تسجّل «أخذته» من الإشعار مباشرة.' },
  { icon: Camera, title: 'صوّر العلبة أو الوصفة', text: 'التطبيق يقرأ اسم الدواء والجرعة وعدد المرات من الصورة، وأنت تراجع وتؤكد.' },
  { icon: Bot, title: 'مساعد ذكي يفهمك', text: 'اكتب أو تكلّم: «بديت بنادول مرتين باليوم لمدة 5 أيام»، ويجهّز لك الجدول كاملًا.' },
  { icon: TriangleAlert, title: 'تنبيه لتداخل الأدوية', text: 'يفحص أدويتك مع بعض بالاعتماد على نشرات الأدوية الرسمية، وينبهك لما يستحق سؤال الصيدلي.' },
  { icon: HeartHandshake, title: 'مصمم لكبار السن', text: 'خط كبير قابل للتكبير، أزرار واضحة، وقراءة الردود بصوت مسموع.' },
  { icon: ShieldCheck, title: 'بياناتك لك وحدك', text: 'حسابك محمي، وصورك محفوظة في مساحة خاصة لا يراها غيرك، وتقدر تحذف كل شيء متى شئت.' },
];

export function Landing() {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await signIn(); } catch { setBusy(false); } };

  return (
    <div className="landing">
      <header className="landing-hero">
        <div className="in">
          <div className="brand"><img src="/icons/icon-192.png" alt="" width="44" height="44" />دوائي</div>
          <h1>لا تشيل هم <span className="hl">مواعيد دواك</span> بعد اليوم</h1>
          <p className="lead">دوائي يذكّرك بكل جرعة في وقتها، ويقرأ علبة الدواء بالتصوير، ويساعدك تفهم أدويتك. مجاني بالكامل وبالعربي.</p>
          <button className="btn btn-block gbtn" onClick={go} disabled={busy}>
            {busy ? <Spinner small /> : <GoogleG />}
            الدخول بحساب Google
          </button>
          <p className="tiny center" style={{ marginTop: 12, opacity: .85 }}>
            <Lock size={14} style={{ verticalAlign: '-2px' }} /> بتسجيل الدخول توافق على<Link className="tap" to="/terms" style={{ color: '#fff' }}>الشروط</Link> و<Link className="tap" to="/privacy" style={{ color: '#fff' }}>سياسة الخصوصية</Link>
          </p>
        </div>
      </header>

      <main className="page no-nav" style={{ paddingTop: 28 }}>
        <div className="stack-lg">
          {FEATURES.map(({ icon: I, title, text }) => (
            <div className="feature" key={title}>
              <div className="ic"><I aria-hidden /></div>
              <div><h3>{title}</h3><p className="muted small" style={{ marginTop: 4 }}>{text}</p></div>
            </div>
          ))}
          <div className="notice warn">
            <TriangleAlert aria-hidden />
            <p>دوائي أداة للتنظيم والتذكير، ولا يُغني عن استشارة الطبيب أو الصيدلي. في الحالات الطارئة اتصل بالإسعاف على 997.</p>
          </div>
          <button className="btn btn-primary btn-block" onClick={go} disabled={busy}>ابدأ الآن مجانًا</button>
        </div>
      </main>
      <footer className="footer">
        <Link to="/privacy">سياسة الخصوصية</Link>·<Link to="/terms">شروط الاستخدام</Link>·<a href="https://github.com/jdf55/dawai" target="_blank" rel="noopener noreferrer">الكود مفتوح المصدر</a>
        <p className="mt">دوائي © {new Date().getFullYear()}</p>
      </footer>
    </div>
  );
}
