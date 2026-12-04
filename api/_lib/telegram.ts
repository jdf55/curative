/** Minimal Telegram Bot API client. */
const token = () => {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error('TELEGRAM_BOT_TOKEN missing');
  return t;
};

export const BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME || '';

export async function tg<T = unknown>(method: string, payload: Record<string, unknown>, timeoutMs = 6000): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    return await r.json();
  } catch (e) {
    return { ok: false, description: (e as Error).message };
  } finally { clearTimeout(t); }
}

/** Compact callback data (Telegram limit: 64 bytes): action|med-uuid-hex|yyyymmdd|hhmm */
export function packDose(action: 't' | 's', medId: string, date: string, time: string) {
  return `${action}|${medId.replace(/-/g, '')}|${date.replace(/-/g, '')}|${time.replace(':', '')}`;
}

export function unpackDose(data: string) {
  const m = /^([ts])\|([0-9a-f]{32})\|(\d{8})\|(\d{4})$/.exec(data || '');
  if (!m) return null;
  const h = m[2];
  return {
    status: m[1] === 't' ? 'taken' as const : 'skipped' as const,
    medId: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
    date: `${m[3].slice(0, 4)}-${m[3].slice(4, 6)}-${m[3].slice(6)}`,
    time: `${m[4].slice(0, 2)}:${m[4].slice(2)}`,
  };
}

/** "Took them all" for a time slot: A|yyyymmdd|hhmm */
export function packAll(date: string, time: string) {
  return `A|${date.replace(/-/g, '')}|${time.replace(':', '')}`;
}
export function unpackAll(data: string) {
  const m = /^A\|(\d{8})\|(\d{4})$/.exec(data || '');
  if (!m) return null;
  return { date: `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6)}`, time: `${m[2].slice(0, 2)}:${m[2].slice(2)}` };
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
