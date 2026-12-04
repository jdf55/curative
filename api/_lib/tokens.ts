import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signed, expiring token embedded in a push notification so "I took it" works from the lock screen. */
export interface QuickPayload { u: string; m: string; ms?: string[]; d: string; t: string; exp: number }

function secret() {
  const s = process.env.QUICKLOG_SECRET;
  if (!s || s.length < 32) throw new Error('QUICKLOG_SECRET missing');
  return s;
}

export function signQuick(p: QuickPayload): string {
  const body = Buffer.from(JSON.stringify(p)).toString('base64url');
  const sig = createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyQuick(token: string): QuickPayload | null {
  if (typeof token !== 'string' || token.length > 2500) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expect = createHmac('sha256', secret()).update(body).digest();
  let got: Buffer;
  try { got = Buffer.from(sig, 'base64url'); } catch { return null; }
  if (got.length !== expect.length || !timingSafeEqual(got, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as QuickPayload;
    if (typeof p.exp !== 'number' || Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
