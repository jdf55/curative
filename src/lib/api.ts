import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(public code: string, public status = 0) { super(code); }
}

/** Calls our serverless API with the user's access token. */
export async function api<T>(path: string, payload: unknown = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError('unauthorized', 401);
  let r: Response;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 75_000);
  try {
    r = await fetch(`/api/${path}`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    throw new ApiError((e as Error).name === 'AbortError' ? 'ai_timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((json as { error?: string }).error || 'server_error', r.status);
  return json as T;
}
