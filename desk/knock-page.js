// For the page: asks the browser whether Doris may knock, and tells the front desk. Loaded from /knock.js.
//   DorisKnock.can()  -> 'yes' | 'on' | 'blocked' | 'add to home screen' | 'no'   (a promise)
//   DorisKnock.on()   -> asks (only call it from a press) and saves; { ok, reason }
//   DorisKnock.off()  -> stops knocking on this browser
window.DorisKnock = (() => {
  const has = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const home = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const post = (p, b) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }).then(r => r.json());
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub = async () => (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) || null;
  async function can() { if (!has) return iphone && !home ? 'add to home screen' : 'no'; if (Notification.permission === 'denied') return 'blocked'; return Notification.permission === 'granted' && await sub() ? 'on' : 'yes'; }
  async function on() {
    try {
      if (!has) return { ok: false, reason: await can() };
      if (await Notification.requestPermission() !== 'granted') return { ok: false, reason: 'blocked' };
      await navigator.serviceWorker.register('/sw.js', { scope: '/' }); const reg = await navigator.serviceWorker.ready;
      const { key } = await (await fetch('/api/knock/key')).json(); const want = bytes(key);
      let s = await reg.pushManager.getSubscription();
      const same = s && s.options.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) === String(want);
      if (s && !same) { await s.unsubscribe(); s = null; }
      s ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
      return await post('/api/knock/on', s.toJSON());
    } catch (e) { return { ok: false, reason: 'no', error: String(e && e.message) }; }
  }
  async function off() { try { const s = await sub(); if (s) { await post('/api/knock/off', { endpoint: s.endpoint }); await s.unsubscribe(); } return { ok: true }; } catch { return { ok: false }; } }
  return { can, on, off };
})();
