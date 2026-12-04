import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Pill, Search, PauseCircle } from 'lucide-react';
import { useData } from '../state/data';
import { Empty, MedThumb } from '../components/ui';
import { countAr, daysSummary, formatDateShort, intervalLabel, timesSummary } from '../lib/labels';

export function Meds() {
  const { meds, ready, now } = useData();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const filtered = useMemo(() => meds.filter((m) => !q || m.name.includes(q) || (m.generic_name || '').toLowerCase().includes(q.toLowerCase())), [meds, q]);
  const isCurrent = (m: (typeof meds)[number]) => m.active && (!m.end_date || m.end_date >= now.date);
  const current = filtered.filter(isCurrent);
  const other = filtered.filter((m) => !isCurrent(m));

  return (
    <main className="page" style={{ paddingBottom: 'calc(var(--nav-h) + 110px + var(--safe-b))' }}>
      <header className="topbar">
        <div className="title"><span className="eyebrow">لديك {countAr(meds.filter(isCurrent).length, 'دواء', 'دواءان', 'أدوية', 'دواءً')} حاليًا</span><h1>أدويتي</h1></div>
      </header>

      {ready && meds.length > 4 && (
        <div className="field" style={{ marginBottom: 14, position: 'relative' }}>
          <Search aria-hidden style={{ position: 'absolute', top: 17, right: 16, width: 22, height: 22, color: 'var(--muted)' }} />
          <input className="input" style={{ paddingRight: 48 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن دواء" aria-label="ابحث عن دواء" />
        </div>
      )}

      {!ready ? <div className="stack"><div className="skeleton" style={{ height: 96 }} /><div className="skeleton" style={{ height: 96 }} /></div>
        : meds.length === 0 ? (
          <Empty icon={<Pill />} title="لا توجد أدوية بعد" text="أضف أدويتك ليذكّرك دوائي بمواعيدها.">
            <button className="btn btn-primary btn-block" onClick={() => nav('/meds/new')}><Plus />أضف دواءً</button>
          </Empty>
        ) : (
          <div className="stack">
            {current.map((m) => (
              <Link key={m.id} to={`/meds/${m.id}`} className="card card-link row" style={{ gap: 14 }}>
                <MedThumb med={m} />
                <div className="grow">
                  <h3>{m.name} {m.strength && <span className="muted small">{m.strength}</span>}</h3>
                  <p className="muted small">{m.schedule_type === 'interval' ? `${intervalLabel(m.interval_hours || 24)} من آخر جرعة${m.total_doses ? ` · ${countAr(m.total_doses, 'جرعة', 'جرعتان', 'جرعات', 'جرعة')}` : ''}` : timesSummary(m.times)}</p>
                  <p className="muted tiny">{m.schedule_type === 'interval' ? (m.total_doses ? 'ينتهي بعد آخر جرعة' : 'مستمر') : <>{daysSummary(m.days_of_week)}{m.end_date ? ` · حتى ${formatDateShort(m.end_date)}` : ' · مستمر'}</>}</p>
                </div>
              </Link>
            ))}
            {other.length > 0 && (
              <>
                <h2 className="section-title">موقوفة أو منتهية</h2>
                {other.map((m) => (
                  <Link key={m.id} to={`/meds/${m.id}`} className="card card-link flat row" style={{ gap: 14 }}>
                    <MedThumb med={m} />
                    <div className="grow"><h3>{m.name}</h3><span className="badge warn mt"><PauseCircle aria-hidden />{m.active ? 'انتهت المدة' : 'موقوف مؤقتًا'}</span></div>
                  </Link>
                ))}
              </>
            )}
          </div>
        )}

      {ready && meds.length > 0 && (
        <button className="btn btn-primary fab" onClick={() => nav('/meds/new')}><Plus />إضافة دواء</button>
      )}
    </main>
  );
}
