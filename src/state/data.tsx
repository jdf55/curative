import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase, PHOTO_BUCKET } from '../lib/supabase';
import type { DoseLog, MedInput, Medication, Separation } from '../lib/types';
import { addDays, localParts, skipBefore } from '../../shared/schedule';
import { useAuth } from './auth';

interface DataCtx {
  meds: Medication[];
  logs: DoseLog[];
  separations: Separation[];
  addSeparation: (a: string, b: string, minutes: number, note?: string) => Promise<void>;
  removeSeparation: (id: string) => Promise<void>;
  logMany: (items: { medId: string; date: string; time: string }[], status: 'taken' | 'skipped') => Promise<void>;
  ready: boolean;
  error: string | null;
  now: { date: string; time: string; dow: number };
  refresh: () => Promise<void>;
  saveMed: (input: Partial<MedInput>, id?: string) => Promise<Medication>;
  setActive: (id: string, active: boolean) => Promise<void>;
  deleteMed: (id: string) => Promise<void>;
  logDose: (medId: string, date: string, time: string, status: 'taken' | 'skipped', loggedAt?: string) => Promise<void>;
  undoDose: (medId: string, date: string, time: string) => Promise<void>;
  photoUrl: (path: string | null) => Promise<string | null>;
  uploadPhoto: (blob: Blob) => Promise<string>;
}

const Ctx = createContext<DataCtx | null>(null);
const HISTORY_DAYS = 35;

export function DataProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const tz = profile?.timezone || 'Asia/Riyadh';
  const [meds, setMeds] = useState<Medication[]>([]);
  const [logs, setLogs] = useState<DoseLog[]>([]);
  const [separations, setSeparations] = useState<Separation[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => localParts(tz));
  const urlCache = useRef(new Map<string, { url: string; exp: number }>());

  // tick every 30s so "overdue" states and the date roll over correctly
  useEffect(() => {
    setNow(localParts(tz));
    const t = setInterval(() => setNow(localParts(tz)), 30_000);
    const onVis = () => { if (document.visibilityState === 'visible') setNow(localParts(tz)); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [tz]);

  const refresh = useCallback(async () => {
    if (!session) return;
    const from = addDays(localParts(tz).date, -HISTORY_DAYS);
    const [m, l, sp] = await Promise.all([
      supabase.from('medications').select('*').order('created_at'),
      supabase.from('dose_logs').select('id,medication_id,scheduled_date,scheduled_time,status,logged_at').gte('scheduled_date', from),
      supabase.from('med_separations').select('id,med_a,med_b,min_minutes,note'),
    ]);
    if (!sp.error) setSeparations(sp.data as Separation[]);
    if (m.error || l.error) { setError('load_failed'); setReady(true); return; }
    setMeds((m.data as Medication[]).map((x) => ({ ...x, skip_before: skipBefore(x.created_at, tz) })));
    setLogs(l.data as DoseLog[]);
    setError(null);
    setReady(true);
  }, [session, tz]);

  useEffect(() => { if (session && profile) refresh(); }, [session, profile?.id, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // refetch when the app comes back to the foreground (a dose may have been logged from a notification)
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'dose-logged') refresh(); };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => { document.removeEventListener('visibilitychange', onVis); navigator.serviceWorker?.removeEventListener('message', onMsg); };
  }, [refresh]);

  const saveMed = useCallback(async (input: Partial<MedInput>, id?: string) => {
    if (id) {
      const { data, error: e } = await supabase.from('medications').update(input).eq('id', id).select('*').single();
      if (e) throw e;
      setMeds((ms) => ms.map((m) => (m.id === id ? { ...(data as Medication), skip_before: skipBefore((data as Medication).created_at, tz) } : m)));
      return data as Medication;
    }
    const { data, error: e } = await supabase.from('medications').insert(input).select('*').single();
    if (e) throw e;
    setMeds((ms) => [...ms, { ...(data as Medication), skip_before: skipBefore((data as Medication).created_at, tz) }]);
    return data as Medication;
  }, [tz]);

  const setActive = useCallback(async (id: string, active: boolean) => {
    await saveMed({ active }, id);
  }, [saveMed]);

  const deleteMed = useCallback(async (id: string) => {
    const med = meds.find((m) => m.id === id);
    const { error: e } = await supabase.from('medications').delete().eq('id', id);
    if (e) throw e;
    if (med?.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([med.photo_path]);
    setMeds((ms) => ms.filter((m) => m.id !== id));
    setSeparations((s) => s.filter((x) => x.med_a !== id && x.med_b !== id));
    setLogs((ls) => ls.filter((l) => l.medication_id !== id));
  }, [meds]);

  const logDose = useCallback(async (medId: string, date: string, time: string, status: 'taken' | 'skipped', loggedAt?: string) => {
    const temp: DoseLog = { id: `tmp-${medId}-${date}-${time}`, medication_id: medId, scheduled_date: date, scheduled_time: time, status, logged_at: loggedAt || new Date().toISOString() };
    const prev = logs;
    setLogs((ls) => [...ls.filter((l) => !(l.medication_id === medId && l.scheduled_date === date && l.scheduled_time === time)), temp]);
    const { data, error: e } = await supabase.from('dose_logs')
      .upsert({ medication_id: medId, scheduled_date: date, scheduled_time: time, status, logged_at: temp.logged_at }, { onConflict: 'medication_id,scheduled_date,scheduled_time' })
      .select('id,medication_id,scheduled_date,scheduled_time,status,logged_at').single();
    if (e) { setLogs(prev); throw e; }
    setLogs((ls) => ls.map((l) => (l.id === temp.id ? (data as DoseLog) : l)));
  }, [logs]);

  const undoDose = useCallback(async (medId: string, date: string, time: string) => {
    const prev = logs;
    setLogs((ls) => ls.filter((l) => !(l.medication_id === medId && l.scheduled_date === date && l.scheduled_time === time)));
    const { error: e } = await supabase.from('dose_logs').delete().match({ medication_id: medId, scheduled_date: date, scheduled_time: time });
    if (e) { setLogs(prev); throw e; }
  }, [logs]);

  const logMany = useCallback(async (items: { medId: string; date: string; time: string }[], status: 'taken' | 'skipped') => {
    if (!items.length) return;
    const now = new Date().toISOString();
    const prev = logs;
    const key = (x: { medication_id: string; scheduled_date: string; scheduled_time: string }) => `${x.medication_id}|${x.scheduled_date}|${x.scheduled_time}`;
    const temps: DoseLog[] = items.map((i) => ({ id: `tmp-${i.medId}-${i.date}-${i.time}`, medication_id: i.medId, scheduled_date: i.date, scheduled_time: i.time, status, logged_at: now }));
    const keys = new Set(temps.map(key));
    setLogs((ls) => [...ls.filter((l) => !keys.has(key(l))), ...temps]);
    const { data, error: e } = await supabase.from('dose_logs')
      .upsert(items.map((i) => ({ medication_id: i.medId, scheduled_date: i.date, scheduled_time: i.time, status, logged_at: now })), { onConflict: 'medication_id,scheduled_date,scheduled_time' })
      .select('id,medication_id,scheduled_date,scheduled_time,status,logged_at');
    if (e) { setLogs(prev); throw e; }
    const saved = new Map((data as DoseLog[]).map((d) => [key(d), d]));
    setLogs((ls) => ls.map((l) => saved.get(key(l)) || l));
  }, [logs]);

  const addSeparation = useCallback(async (a: string, b: string, minutes: number, note?: string) => {
    const { data, error: e } = await supabase.from('med_separations').insert({ med_a: a, med_b: b, min_minutes: minutes, note: note || null }).select('id,med_a,med_b,min_minutes,note').single();
    if (e) throw e;
    setSeparations((s) => [...s, data as Separation]);
  }, []);

  const removeSeparation = useCallback(async (id: string) => {
    const { error: e } = await supabase.from('med_separations').delete().eq('id', id);
    if (e) throw e;
    setSeparations((s) => s.filter((x) => x.id !== id));
  }, []);

  const photoUrl = useCallback(async (path: string | null) => {
    if (!path) return null;
    const c = urlCache.current.get(path);
    if (c && c.exp > Date.now()) return c.url;
    const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600);
    if (!data?.signedUrl) return null;
    urlCache.current.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60_000 });
    return data.signedUrl;
  }, []);

  const uploadPhoto = useCallback(async (blob: Blob) => {
    if (!session) throw new Error('unauthorized');
    const path = `${session.user.id}/${crypto.randomUUID()}.jpg`;
    const { error: e } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (e) throw e;
    return path;
  }, [session]);

  const value = useMemo(() => ({ meds, logs, separations, addSeparation, removeSeparation, logMany, ready, error, now, refresh, saveMed, setActive, deleteMed, logDose, undoDose, photoUrl, uploadPhoto }),
    [meds, logs, separations, addSeparation, removeSeparation, logMany, ready, error, now, refresh, saveMed, setActive, deleteMed, logDose, undoDose, photoUrl, uploadPhoto]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData outside provider');
  return c;
}
