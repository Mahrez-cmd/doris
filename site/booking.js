// "Snip & Style": a small sample booking site for testing Doris the tester. Not the jumper shop.
// It has a few real, deliberate bugs, so a tester has something true to find:
//  - an empty form is refused with no message at all;
//  - any text is accepted as an email address;
//  - a very long name makes the server fail (500);
//  - letters with accents are stripped from the name;
//  - pressing "Book" twice quickly makes two bookings;
//  - the "Prices" link is dead (404), and the booking page logs a script error;
//  - the opening-hours table on the home page is too wide for a phone.
// Three more things can break overnight (BREAKS), for showing a morning visit: the Book button's script goes missing,
// the Prices page goes missing, the opening hours spill off a phone screen. They come and go without touching the fixes.
// Each visitor gets their own copy (data/sites/<key>.json). Fixes: switches on /keeper, like the shop.
'use strict';
const fs = require('fs'), path = require('path');
const FIXES = { empty: 'Say which boxes are missing', email: 'Check the email address', long: 'Cope with long names', accents: 'Keep accented letters', twice: 'Ignore a second press', prices: 'Mend the Prices link', phone: 'Fit the opening hours on a phone', script: 'Mend the booking page script' };
const BREAKS = { button: 'The Book button stops working', prices: 'The Prices page goes missing', hours: 'The opening hours spill off a phone screen' };
function createBooking({ dataDir }) {
  const dir = path.join(dataDir, 'sites'); fs.mkdirSync(dir, { recursive: true });
  const file = k => path.join(dir, k.replace(/[^\w-]/g, '') + '.json');
  const load = k => { try { return JSON.parse(fs.readFileSync(file(k), 'utf8')); } catch { return { fixes: Object.fromEntries(Object.keys(FIXES).map(f => [f, false])), bookings: [] }; } };
  const store = (k, s) => fs.writeFileSync(file(k), JSON.stringify(s));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // verify: the owner's proof code for Doris, if they have put one on the site
  const page = (title, body, extra = '', verify = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8">${verify ? `<meta name="doris-verify" content="${esc(verify)}">` : ''}<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Snip &amp; Style</title>
<style>body{font:17px/1.5 Georgia,serif;margin:0;background:#f6f1ea;color:#2a2320}header{background:#2a2320;color:#f6f1ea;padding:14px 20px}header a{color:#f6f1ea;margin-right:16px}
main{max-width:620px;margin:20px auto;padding:0 16px}label{display:block;margin:12px 0 4px}input,select,textarea{font:inherit;padding:8px;width:100%;box-sizing:border-box}
button{font:inherit;margin-top:16px;padding:10px 22px;background:#8a3b2e;color:#fff;border:0;border-radius:6px}.ok{background:#e4f2e4;padding:12px;border-radius:6px}.err{color:#a11}</style>${extra}</head>
<body><header><b>Snip &amp; Style</b> &nbsp; <a href="./">Home</a><a href="book">Book</a><a href="prices">Prices</a></header><main>${body}</main></body></html>`;
  const body = req => new Promise(ok => { let s = ''; req.on('data', d => { s += d; if (s.length > 20000) req.destroy(); }); req.on('end', () => ok(Object.fromEntries(new URLSearchParams(s)))); });
  async function handle(req, res, { base, key, keeper }) {
    const url = new URL(req.url, 'http://x'); const p = url.pathname.slice(base.length) || '/';
    const s = load(key); const broke = s.broke || {}; const f = { ...s.fixes, ...(broke.prices ? { prices: false } : {}), ...(broke.hours ? { phone: false } : {}) }; const pg = (t, b, e = '') => page(t, b, e, s.verify || '');
    const send = (code, html) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(html); };
    if (p === '/doris-verify.txt') { if (!s.verify) return send(404, pg('Not found', '<h1>Page not found</h1>')); res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end(s.verify + '\n'); }
    if (p === '/' ) return send(200, pg('Welcome', `<h1>Snip &amp; Style</h1><p>Haircuts in Snowbury. Book a time online in a minute.</p><p><a href="book">Book a haircut</a></p>${f.phone ? '<h2>Opening hours</h2><p>Monday, Tuesday, Thursday and Friday 9–5<br>Wednesday 9–8</p>' : '<table style="width:720px;border-collapse:collapse;margin-top:20px"><tr><th>Opening hours</th><td>Mon 9–5</td><td>Tue 9–5</td><td>Wed 9–8</td><td>Thu 9–5</td><td>Fri 9–5</td></tr></table>'}`));
    if (p === '/prices') return f.prices ? send(200, pg('Prices', '<h1>Prices</h1><p>Cut £25 · Cut and finish £35 · Children £15</p>')) : send(404, pg('Not found', '<h1>Page not found</h1>'));
    if (p === '/book' && req.method === 'GET') {
      const err = url.searchParams.get('missing');
      return send(200, pg('Book', `<h1>Book a haircut</h1>${err && f.empty ? `<p class="err">Please fill in: ${esc(err)}</p>` : ''}
<form method="post" action="book" id="f"><label for="name">Your name</label><input id="name" name="name"><label for="email">Email</label><input id="email" name="email">
<label for="day">Day</label><select id="day" name="day"><option>Monday</option><option>Tuesday</option><option>Wednesday</option><option>Thursday</option><option>Friday</option></select>
<label for="time">Time</label><select id="time" name="time"><option>10:00</option><option>11:30</option><option>14:00</option><option>16:30</option></select>
<button ${broke.button ? 'type="button" onclick="sendBooking()"' : 'type="submit"'}>Book</button></form>`, f.script ? '' : '<script>window.addEventListener("load",()=>{ bookingWidget.init(); });</script>'));
    }
    if (p === '/book' && req.method === 'POST') {
      const b = await body(req); let name = String(b.name || '').trim(); const email = String(b.email || '').trim();
      const missing = [!name && 'your name', !email && 'email'].filter(Boolean);
      if (missing.length) { res.writeHead(303, { location: `book?missing=${encodeURIComponent(missing.join(', '))}` }); return res.end(); }
      if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(200, pg('Book', `<h1>Book a haircut</h1><p class="err">That email address doesn't look right.</p><p><a href="book">Back to the form</a></p>`));
      if (!f.long && name.length > 60) return send(500, pg('Error', '<h1>Internal Server Error</h1>'));
      if (!f.accents) name = name.replace(/[^\x20-\x7e]/g, '');
      const now = Date.now(); const dup = s.bookings.find(x => x.email === email && x.day === b.day && x.time === b.time && now - x.at < 5000);
      if (!(f.twice && dup)) { await new Promise(ok => setTimeout(ok, 400)); s.bookings.push({ name, email, day: b.day, time: b.time, at: now }); store(key, s); }
      const mine = s.bookings.filter(x => x.email === email).length;
      return send(200, pg('Booked', `<div class="ok"><h1>You're booked!</h1><p>Thank you, ${esc(name)}. ${esc(b.day)} at ${esc(b.time)}.</p><p>Bookings under ${esc(email)}: ${mine}</p></div><p><a href="./">Home</a></p>`));
    }
    if (p === '/keeper' && keeper) {
      if (req.method === 'POST') { const b = await body(req); if (b.fix in FIXES) { s.fixes[b.fix] = b.on === '1'; store(key, s); } if ('verify' in b) { s.verify = String(b.verify).trim().replace(/[^\w-]/g, '').slice(0, 60); store(key, s); } res.writeHead(303, { location: 'keeper' }); return res.end(); }
      return send(200, pg('Owner', `<h1>Your site's settings</h1><form method="post" action="keeper"><label for="verify">Doris's proof code (goes in a meta tag on every page and in /doris-verify.txt)</label><input id="verify" name="verify" value="${esc(s.verify || '')}"><button>Save the code on my site</button></form><h2>Fixes</h2>${Object.entries(FIXES).map(([k, t]) => `<form method="post" action="keeper"><input type="hidden" name="fix" value="${k}"><input type="hidden" name="on" value="${f[k] ? 0 : 1}"><button>${f[k] ? 'Fixed' : 'Broken'}</button> ${esc(t)}</form>`).join('')}<p>Bookings so far: ${s.bookings.length}</p>`));
    }
    return send(404, pg('Not found', '<h1>Page not found</h1>'));
  }
  const exists = k => fs.existsSync(file(k));
  return { handle, load, store, exists, FIXES, BREAKS };
}
module.exports = { createBooking, FIXES, BREAKS };
