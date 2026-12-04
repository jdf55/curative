import type { IncomingMessage, ServerResponse } from 'node:http';

/** Minimal request/response types for Vercel Node functions (the runtime adds these helpers). */
export type VercelRequest = IncomingMessage & { body?: unknown; query: Record<string, string | string[]> };
export type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => VercelResponse;
  send: (body: unknown) => VercelResponse;
};
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || '';

let _admin: SupabaseClient | null = null;
/** Service-role client. Bypasses RLS: only use after the caller is authenticated and every query is scoped to their id. */
export function admin(): SupabaseClient {
  if (!_admin) {
    if (!SUPABASE_URL || !SERVICE_KEY) throw new HttpError(500, 'server_not_configured');
    _admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return _admin;
}

/** A client that acts as the signed-in user, so RLS applies. */
export function asUser(token: string): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export class HttpError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export async function requireUser(req: VercelRequest): Promise<{ user: User; token: string }> {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || token.length > 4096) throw new HttpError(401, 'unauthorized');
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthorized');
  return { user: data.user, token };
}

/** Per-user daily AI quota (free tier protection). Also enforces that the user consented to AI processing. */
export async function rateLimit(userId: string, limit = Number(process.env.AI_DAILY_LIMIT || 60)) {
  const { data: prof } = await admin().from('profiles').select('ai_consent_at').eq('id', userId).maybeSingle();
  if (!prof?.ai_consent_at) throw new HttpError(403, 'ai_consent_required');
  const { data, error } = await admin().rpc('ai_usage_hit', { p_user: userId, p_limit: limit });
  if (error) throw new HttpError(500, 'rate_limit_failed');
  if (data !== true) throw new HttpError(429, 'daily_limit');
}

export function allowMethod(req: VercelRequest, method: string) {
  if (req.method !== method) throw new HttpError(405, 'method_not_allowed');
}

/** Same-origin guard for state-changing requests coming from browsers. */
export function checkOrigin(req: VercelRequest) {
  const origin = req.headers.origin;
  if (!origin) return; // non-browser clients still need a valid bearer token
  const allowed = (process.env.ALLOWED_ORIGINS || 'https://mydawai.vercel.app,https://curative-chi.vercel.app')
    .split(',').map((s) => s.trim());
  const host = req.headers.host ? `https://${req.headers.host}` : '';
  if (!allowed.includes(origin) && origin !== host) throw new HttpError(403, 'bad_origin');
}

export function body<T = Record<string, unknown>>(req: VercelRequest): T {
  const b = req.body;
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'bad_body');
  return b as T;
}

export function handler(fn: (req: VercelRequest, res: VercelResponse) => Promise<unknown>) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.status(200).json(out ?? { ok: true });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const code = e instanceof HttpError ? e.code : 'server_error';
      if (status >= 500) console.error('[api]', req.url, e instanceof Error ? e.message : e);
      if (!res.headersSent) res.status(status).json({ error: code });
    }
  };
}

export function str(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}
