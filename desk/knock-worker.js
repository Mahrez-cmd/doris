// Runs in the visitor's browser when Doris knocks, even with her page closed. Served as /sw.js.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(n.title || 'Doris', { body: n.body || 'There is a letter for you.', icon: '/doris/icon-192.png', tag: 'doris-letter', renotify: true, data: { open: typeof n.open === 'string' && n.open.startsWith('/') ? n.open : '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const to = new URL(e.notification.data?.open || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => { const c = l.find(x => new URL(x.url).origin === self.location.origin); if (c) { await c.focus(); return c.navigate(to).catch(() => null); } return self.clients.openWindow(to); }));
});
