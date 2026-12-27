// Everything the page asks the server, in one place: a name that changes there changes here and nowhere else.
'use strict';
const Api = (() => {
  const WHY = { 'already on it': 'She’s out on a visit already.', busy: 'She’s busy with something else for you. Try again when she’s done.' };
  const get = path => fetch(path, { headers: { accept: 'application/json' } }).then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))));
  const post = async (path, body) => {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).catch(() => { throw new Error('That didn’t get through. Check your connection and try again.'); });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) { const e = new Error(WHY[j.reason] ?? 'It didn’t go through. Please try again.'); e.code = r.status; e.said = j.ok === false && !(j.reason in WHY); throw e; } return j;   // said: the desk gives its reason in a message of its own
  };
  let skew = 0;   // the visitor's clock against the server's, so "1:20 so far" is right on a clock that's wrong
  return {
    now: () => Date.now() + skew,
    async state(after) { const r = await fetch('/api/state?after=' + after).catch(() => { throw new Error('offline'); }); if (!r.ok) throw new Error(String(r.status)); const d = Date.parse(r.headers.get('date') || ''); if (d) skew = Math.abs(d - Date.now()) > 3000 ? d - Date.now() : 0; return r.json(); },
    test: () => get('/api/test/latest'),
    // a site's own copy of the sample site: its owner's settings page takes an ordinary form
    sample: (owner, fields) => fetch(owner, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) }).then(r => r.ok ? true : Promise.reject(new Error('The sample site didn’t answer. Please try again.'))),
    say: text => post('/api/chat', { text }), testShop: () => post('/api/test-demo'), shopping: () => post('/api/go'), mendShop: (fix, on) => post('/api/keeper', { fix, on }),
    recheck: text => post('/api/recheck').catch(e => e.code === 404 ? post('/api/chat', { text }) : Promise.reject(e)),   // typed words do the same, unless something else came after the test
    take: () => post('/api/care/take'), round: () => post('/api/care/go'), stop: forget => post('/api/care/stop', forget ? { forget: true } : {}), leave: (key, on) => post('/api/care/leave', { key, on }),
    full: () => post('/api/care/full'), seen: () => post('/api/care/seen'), morning: what => post('/api/morning-demo', what ? { what } : {}),
    voice: n => `/api/voice/${n}.mp3`, shot: s => `/api/shot/${s}`,
    doris: (face, crop = 'full', lights = 0) => `/doris/${face}-${lights}-${crop}.svg`,
  };
})();
