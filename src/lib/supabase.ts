import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

/**
 * In-tab lock. The default cross-tab navigator.locks lock waits forever, and on phones a frozen
 * background tab (e.g. the tab left over from Google sign-in) can hold it indefinitely, which made
 * every save hang with an endless spinner. A per-tab queue keeps refreshes ordered without that risk.
 */
const queues = new Map<string, Promise<unknown>>();
async function tabLock<R>(name: string, _timeout: number, fn: () => Promise<R>): Promise<R> {
  const prev = queues.get(name) || Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => { release = r; });
  const chain = prev.then(() => mine);
  queues.set(name, chain);
  // never wait more than 10s for a previous holder
  await Promise.race([prev.catch(() => {}), new Promise((r) => setTimeout(r, 10_000))]);
  try { return await fn(); }
  finally {
    release();
    if (queues.get(name) === chain) queues.delete(name);
  }
}

/** Every network call gets a deadline so a bad connection shows an error instead of loading forever. */
function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
  const isUpload = init?.method && init.method !== 'GET' && String(input).includes('/storage/');
  const ms = isUpload ? 60_000 : 25_000;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  init?.signal?.addEventListener('abort', () => ctrl.abort());
  return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(t));
}

export const supabase = createClient(url, anon, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'dawai-auth', lock: tabLock },
  global: { fetch: fetchWithTimeout },
});

export const PHOTO_BUCKET = 'med-photos';
