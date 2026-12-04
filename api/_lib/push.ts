import webpush from 'web-push';
import { admin } from './core.js';

let configured = false;
function setup() {
  if (configured) return;
  const pub = process.env.VITE_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) throw new Error('VAPID keys missing');
  webpush.setVapidDetails('https://mydawai.vercel.app', pub, priv);
  configured = true;
}

export interface Sub { id: string; endpoint: string; p256dh: string; auth: string }

/** Sends to every subscription; removes dead ones (404/410). Returns number delivered. */
export async function sendToSubs(subs: Sub[], payload: Record<string, unknown>, ttl = 3600) {
  setup();
  let ok = 0;
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: ttl, urgency: 'high' });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(s.id);
      else console.error('[push] send failed', code);
    }
  }));
  if (dead.length) await admin().from('push_subscriptions').delete().in('id', dead);
  return ok;
}
