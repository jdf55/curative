import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Bot, CalendarCheck, ChartColumn, Pill, Syringe, Droplet, SprayCan, Tablets, Wind, Bandage, X } from 'lucide-react';
import type { MedForm, Medication } from '../lib/types';
import { useData } from '../state/data';

/* ── toast ── */
interface Toast { id: number; text: string; action?: { label: string; run: () => void } }
const ToastCtx = createContext<(text: string, action?: Toast['action']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number>();
  const show = useCallback((text: string, action?: Toast['action']) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), text, action });
    timer.current = window.setTimeout(() => setToast(null), action ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toast-wrap" aria-live="polite" role="status">
        {toast && (
          <div className="toast" key={toast.id}>
            <span>{toast.text}</span>
            {toast.action && <button onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}

/* ── sheet ── */
export function Sheet({ open, onClose, title, children, labelledBy }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('button, input, textarea, select, a')?.focus(), 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} aria-labelledby={labelledBy} ref={ref}>
        <div className="sheet-handle" />
        {title && (
          <div className="row-between" style={{ marginBottom: 14 }}>
            <h2>{title}</h2>
            <button className="icon-btn plain" onClick={onClose} aria-label="إغلاق"><X /></button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function ConfirmSheet({ open, title, body, confirmLabel, danger, onConfirm, onClose, busy }: {
  open: boolean; title: string; body: ReactNode; confirmLabel: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stack">
        <div className="muted">{body}</div>
        <button className={`btn btn-block ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
          {busy ? <span className="spinner sm" /> : confirmLabel}
        </button>
        <button className="btn btn-block btn-ghost" onClick={onClose}>تراجع</button>
      </div>
    </Sheet>
  );
}

/* ── small atoms ── */
export function Spinner({ small }: { small?: boolean }) {
  return <span className={`spinner${small ? ' sm' : ''}`} role="progressbar" aria-label="جارٍ التحميل" />;
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
}

export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="ic">{icon}</div>
      <h2>{title}</h2>
      {text && <p className="muted mt">{text}</p>}
      {children && <div className="mt-lg">{children}</div>}
    </div>
  );
}

const FORM_ICON: Record<MedForm, typeof Pill> = {
  tablet: Tablets, capsule: Pill, syrup: Droplet, injection: Syringe, drops: Droplet, inhaler: Wind, cream: SprayCan, patch: Bandage, other: Pill,
};
export function FormIcon({ form }: { form: MedForm }) {
  const I = FORM_ICON[form] || Pill;
  return <I aria-hidden />;
}

export function MedThumb({ med, large }: { med: Pick<Medication, 'photo_path' | 'form' | 'color' | 'name'>; large?: boolean }) {
  const { photoUrl } = useData();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; photoUrl(med.photo_path).then((u) => on && setUrl(u)); return () => { on = false; }; }, [med.photo_path, photoUrl]);
  if (url) return <img className={`med-thumb${large ? ' lg' : ''}`} src={url} alt={`صورة ${med.name}`} loading="lazy" />;
  return <div className={`med-thumb c-${med.color}${large ? ' lg' : ''}`} aria-hidden><FormIcon form={med.form} /></div>;
}

export function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 46, c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  return (
    <div className="ring" role="img" aria-label={`أخذت ${done} من ${total} جرعات اليوم`}>
      <svg viewBox="0 0 112 112">
        <circle className="track" cx="56" cy="56" r={r} fill="none" strokeWidth="10" />
        <circle className="bar" cx="56" cy="56" r={r} fill="none" strokeWidth="10" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <div className="label"><div><b className="kbd-num">{done}/{total}</b><span>جرعات اليوم</span></div></div>
    </div>
  );
}

/* ── navigation ── */
export function BottomNav() {
  const items = [
    { to: '/today', label: 'اليوم', icon: CalendarCheck },
    { to: '/meds', label: 'أدويتي', icon: Pill },
    { to: '/assistant', label: 'المساعد', icon: Bot },
    { to: '/insights', label: 'التقارير', icon: ChartColumn },
  ];
  return (
    <nav className="bottom-nav" aria-label="التنقل الرئيسي">
      <ul>
        {items.map(({ to, label, icon: I }) => (
          <li key={to}>
            <NavLink to={to} className={({ isActive }) => (isActive ? 'active' : '')}>
              <span className="nav-pill"><I aria-hidden /></span>
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
