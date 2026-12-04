/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// SPA navigation fallback (offline-capable shell), never for API calls
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

interface PushData { title?: string; body?: string; tag?: string; url?: string; quick?: string; quickLabel?: string }

self.addEventListener('push', (event) => {
  let data: PushData = {};
  try { data = event.data?.json() ?? {}; } catch { data = { title: 'دوائي', body: event.data?.text() }; }
  const opts: NotificationOptions & { actions?: { action: string; title: string }[]; renotify?: boolean; vibrate?: number[] } = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'dawai',
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200],
    lang: 'ar',
    dir: 'rtl',
    data: { url: data.url || '/today', quick: data.quick },
    actions: data.quick ? [{ action: 'taken', title: data.quickLabel || '✓ أخذته' }, { action: 'open', title: 'فتح التطبيق' }] : [],
  };
  event.waitUntil(self.registration.showNotification(data.title || 'دوائي', opts));
});

self.addEventListener('notificationclick', (event) => {
  const n = event.notification;
  const { url, quick } = (n.data || {}) as { url?: string; quick?: string };
  n.close();
  if (event.action === 'taken' && quick) {
    event.waitUntil((async () => {
      const r = await fetch('/api/dose/quick', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: quick }) }).catch(() => null);
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      all.forEach((c) => c.postMessage({ type: 'dose-logged' }));
      if (!r || !r.ok) {
        await self.registration.showNotification('لم نتمكن من التسجيل', { body: 'افتح دوائي وسجّل الجرعة من شاشة اليوم.', icon: '/icons/icon-192.png', tag: 'quick-fail', data: { url: '/today' } });
      }
    })());
    return;
  }
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = url || '/today';
    for (const c of all) {
      if ('focus' in c) { await (c as WindowClient).focus(); (c as WindowClient).navigate?.(target).catch(() => {}); return; }
    }
    await self.clients.openWindow(target);
  })());
});
