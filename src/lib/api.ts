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
  try {
    r = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError('network');
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((json as { error?: string }).error || 'server_error', r.status);
  return json as T;
}
