import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { disablePush } from '../lib/push';
import type { Profile } from '../lib/types';

interface AuthCtx {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
  avatarUrl: string | null;
}

const Ctx = createContext<AuthCtx | null>(null);

const LOCAL_PREFS = 'dawai_prefs';

/** Applies display preferences to <html>. Also cached locally so the first paint is right. */
export function applyPrefs(p: Pick<Profile, 'text_scale' | 'high_contrast' | 'theme'>) {
  const root = document.documentElement;
  root.dataset.scale = String(p.text_scale ?? 1);
  root.dataset.contrast = p.high_contrast ? 'high' : 'normal';
  const dark = p.theme === 'dark' || (p.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#11100E' : '#0B5D45');
  try { localStorage.setItem(LOCAL_PREFS, JSON.stringify({ text_scale: p.text_scale, high_contrast: p.high_contrast, theme: p.theme })); } catch { /* private mode */ }
}

export function restoreLocalPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(LOCAL_PREFS) || 'null');
    applyPrefs(p || { text_scale: 1, high_contrast: false, theme: 'system' });
  } catch { applyPrefs({ text_scale: 1, high_contrast: false, theme: 'system' }); }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (uid: string) => {
    for (let i = 0; i < 3; i++) {
      const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
      if (data) {
        const p = data as Profile;
        // keep the user's real timezone
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz && tz !== p.timezone && !p.onboarded) {
          await supabase.from('profiles').update({ timezone: tz }).eq('id', uid);
          p.timezone = tz;
        }
        setProfile(p);
        applyPrefs(p);
        return;
      }
      await new Promise((r) => setTimeout(r, 600)); // trigger may lag right after sign-up
    }
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) await loadProfile(data.session.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // never call Supabase synchronously inside this callback (it runs under the auth lock)
      if (event === 'SIGNED_IN' && s) setTimeout(() => loadProfile(s.user.id), 0);
      if (event === 'SIGNED_OUT') {
        setProfile(null);
        disablePush().catch(() => {});
        try { sessionStorage.clear(); } catch { /* ignore */ }
      }
    });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => setProfile((p) => { if (p) applyPrefs(p); return p; });
    mq.addEventListener('change', onScheme);
    return () => { alive = false; sub.subscription.unsubscribe(); mq.removeEventListener('change', onScheme); };
  }, [loadProfile]);

  const signIn = useCallback(async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/today`, queryParams: { prompt: 'select_account' } },
    });
  }, []);

  const signOut = useCallback(async () => {
    // don't leave health data or this device's reminders behind on a shared phone
    try { await disablePush(); } catch { /* ignore */ }
    try { sessionStorage.clear(); } catch { /* ignore */ }
    await supabase.auth.signOut();
    setProfile(null);
    window.location.assign('/');
  }, []);

  const updateProfile = useCallback(async (patch: Partial<Profile>) => {
    if (!profile) return;
    const next = { ...profile, ...patch };
    setProfile(next);
    applyPrefs(next);
    const allowed = ['display_name', 'text_scale', 'high_contrast', 'theme', 'timezone', 'followup_minutes', 'onboarded', 'ai_consent_at', 'private_notifications', 'wake_time', 'breakfast_time', 'lunch_time', 'dinner_time', 'bed_time'] as const;
    const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => (allowed as readonly string[]).includes(k)));
    const { error } = await supabase.from('profiles').update(clean).eq('id', profile.id);
    if (error) { setProfile(profile); applyPrefs(profile); throw error; }
  }, [profile]);

  const avatarUrl = (session?.user.user_metadata?.avatar_url as string | undefined) || null;

  const value = useMemo(() => ({ session, profile, loading, signIn, signOut, updateProfile, avatarUrl }),
    [session, profile, loading, signIn, signOut, updateProfile, avatarUrl]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
