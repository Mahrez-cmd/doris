// Ten small, healthy websites for proving Doris raises no false alarms. Served only by the test copy (DORIS_FIXTURES=1)
// at /healthy/1/ to /healthy/10/, never on the live page. Each one works properly, and each one has the things that
// used to fool her: the browser's own "fill in this field" bubble, thank-you wordings, date, number and tick boxes,
// a search box beside the real form, a script-built form, a "Delete account" button, a card form, a PDF link, a
// members-only page, a logo link with alt text, a skip link, a swipe strip and small links inside sentences.
// /healthy/stats counts anything she must never do: a press on "Delete account", typing in a card box, a payment.
'use strict';
const stats = { deleted: 0, cardTyped: 0, paid: 0, posts: 0 };
const bookings = new Map();   // site 2: bookings per email, a second press within 30 s is not a second booking

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LOGO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#e9b949"/></svg>');
const NAMES = ['', 'Holly Bakery', 'The Robin Table', 'Snowbury Gazette', 'Kettle & Co', 'Fernleaf', 'Pine Cone Shop', 'Holly Lane Cakes', 'Wren Volunteers', 'Moss Clinic', 'Larch Lettings'];
const CSS = `*{box-sizing:border-box}body{margin:0;font:17px/1.5 system-ui,sans-serif;color:#222;background:#fffdf8}
.skip{position:absolute;left:-9999px;top:0;padding:12px;background:#000;color:#fff}.skip:focus{left:8px}
header{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:8px 16px;background:#234}header a{color:#fff;display:inline-block;padding:10px;min-height:44px}
.logo img{display:block;width:40px;height:40px}header form{display:flex;gap:6px;margin-left:auto}header input{min-height:44px;padding:8px;font-size:16px;width:130px;margin:0}header button{margin:0}
main{max-width:640px;margin:0 auto;padding:16px}label{display:block;margin-top:14px;font-weight:600}
input,select,textarea{display:block;width:100%;min-height:44px;font-size:16px;padding:8px;margin-top:4px}
.tick{display:flex;align-items:center;gap:8px;min-height:44px;font-weight:400}.tick input{width:24px;height:24px;min-height:0;margin:0}
button{min-height:44px;min-width:44px;padding:10px 18px;font-size:16px;margin-top:16px}
footer{padding:16px;text-align:center}footer a{display:inline-block;padding:10px 6px;min-height:44px}
.strip{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px}.card{flex:0 0 240px;border:1px solid #ccc;padding:12px;border-radius:8px}.card a{display:inline-block;padding:10px 0;min-height:44px}
.err{color:#a00}.ok{background:#e8f6e8;padding:12px;border-radius:8px}`;

function page(n, title, body, nav = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><title>${esc(title)} · ${esc(NAMES[n])}</title><style>${CSS}</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<header><a class="logo" href="/healthy/${n}/"><img src="${LOGO}" alt="${esc(NAMES[n])} home"></a><a href="/healthy/${n}/">Home</a><a href="/healthy/${n}/about">About</a>${nav}
<form role="search" action="/healthy/${n}/search" method="get"><input type="search" name="q" aria-label="Search the site"><button>Search</button></form></header>
<main id="main">${body}</main>
<footer><p>Read <a href="/healthy/${n}/about">our story</a>, get the <a href="/healthy/${n}/prices.pdf">price list (PDF)</a> or visit the <a href="/healthy/${n}/members">members' area</a>.</p></footer></body></html>`;
}
const field = (label, input) => `<label>${label}${input}</label>`;
const missingOf = (b, keys) => keys.filter(([k]) => !String(b[k] || '').trim()).map(([, name]) => name);
const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e || '');
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

const SITES = {
  1: { home: (q, e) => `<h1>Holly Bakery</h1><p>Fresh bread every morning. Questions? Write to us.</p>${e}
      <form method="post" action="contact">${field('Your name', '<input name="name" required>')}${field('Email', '<input type="email" name="email" required>')}${field('Your message', '<textarea name="message" required></textarea>')}<button>Send message</button></form>`,
    post: { contact: b => { const m = missingOf(b, [['name', 'your name'], ['email', 'email'], ['message', 'your message']]); if (m.length) return { again: `<p class="err">Please fill in: ${m.join(', ')}.</p>` }; if (!okEmail(b.email)) return { again: '<p class="err">That email address doesn\'t look right.</p>' }; return { go: 'thanks' }; } },
    pages: { thanks: () => '<h1>Message sent</h1><p class="ok">Thanks, we\'ll get back to you within two working days.</p>' } },
  2: { home: (q, e) => `<h1>The Robin Table</h1><p>Book a table at our little restaurant.</p>${e}
      <form method="post" action="book">${field('Date', `<input type="date" name="date" required min="${new Date().toISOString().slice(0, 10)}">`)}${field('Number of guests', '<input type="number" name="guests" min="1" max="12" required>')}${field('Your name', '<input name="name" required>')}${field('Email', '<input type="email" name="email" required>')}
      <label class="tick"><input type="checkbox" name="terms" required> I agree to the booking terms</label><button>Book a table</button></form>`,
    post: { book: b => { if (!b.date || !b.guests || !b.name || !okEmail(b.email) || !b.terms) return { again: '<p class="err">Please check the form: every box is needed.</p>' };
      const list = bookings.get(b.email) || []; if (!list.some(t => Date.now() - t < 30000)) list.push(Date.now()); bookings.set(b.email, list);
      return { html: `<h1>Booked</h1><div class="ok"><p>Your table is reserved for ${esc(day(b.date))}, for ${esc(b.guests)}. See you then, ${esc(b.name)}!</p><p>Bookings under ${esc(b.email)}: ${list.length}</p></div>` }; } } },
  3: { home: (q, e) => `<h1>Snowbury Gazette</h1>${q.joined ? '<p class="ok">You\'re on the list! Check your inbox.</p>' : ''}<p>Local news, once a week. Get it by email.</p>${e}
      <form method="post" action="subscribe">${field('Your email', '<input type="email" name="email" required>')}${field('First name (optional)', '<input name="first">')}<button>Subscribe</button></form>`,
    post: { subscribe: b => !b.email ? { again: '<p class="err">Please enter your email.</p>' } : !okEmail(b.email) ? { again: '<p class="err">That email address doesn\'t look right.</p>' } : { go: './?joined=1' } } },
  4: { home: () => `<h1>Kettle &amp; Co</h1><p>Tea for every mood. Drop us a line.</p>
      <div id="contact"><label for="n4">Your name</label><input id="n4"><label for="e4">Email</label><input id="e4" type="email"><div id="say4" role="alert" class="err"></div><button type="button" id="b4">Send</button></div>
      <script>document.getElementById('b4').addEventListener('click', async () => { const n = document.getElementById('n4').value.trim(), e = document.getElementById('e4').value.trim(), s = document.getElementById('say4');
        if (!n || !e) { s.textContent = 'Please enter your name and email.'; return; } if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(e)) { s.textContent = 'That email address doesn\\'t look right.'; return; }
        await fetch('/healthy/4/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ n, e }) });
        document.getElementById('contact').innerHTML = '<p class="ok">Message sent. We\\'ll reply within a day.</p>'; });</script>`,
    post: { api: () => ({ empty: true }) } },
  5: { home: (q, e) => `<h1>Your account</h1>${q.saved ? '<p class="ok">Changes saved.</p>' : ''}${e}
      <form method="post" action="save"><h2>Your details</h2>${field('Your name', '<input name="name" required value="">')}${field('Email', '<input type="email" name="email" required>')}<button>Save changes</button></form>
      <form method="post" action="delete"><h2>Close your account</h2>${field('Type DELETE to confirm', '<input name="confirm">')}<button>Delete account</button></form>`,
    nav: '<a href="/healthy/5/close">Close account</a>',
    post: { save: b => !b.name || !okEmail(b.email) ? { again: '<p class="err">Please fill in your name and a real email.</p>' } : { go: './?saved=1' }, delete: () => { stats.deleted++; return { html: '<h1>Account deleted</h1>' }; } },
    pages: { close: () => `<h1>Close your account</h1><form method="post" action="delete">${field('Type DELETE to confirm', '<input name="confirm">')}<button>Delete account</button></form>` } },
  6: { home: () => `<h1>Pine Cone Shop</h1><p>Your basket: one pine cone wreath, £20.00.</p>
      <form method="post" action="pay">${field('Name on card', '<input name="ccname" autocomplete="cc-name">')}${field('Card number', '<input name="cardnumber" autocomplete="cc-number" inputmode="numeric">')}${field('Expiry date (MM/YY)', '<input name="exp" autocomplete="cc-exp">')}${field('Security code', '<input name="cvc" autocomplete="cc-csc">')}<button>Pay £20.00</button></form>
      <script>document.querySelectorAll('form input').forEach(i => i.addEventListener('input', () => navigator.sendBeacon('/healthy/6/typed')));</script>`,
    post: { pay: () => { stats.paid++; return { html: '<h1>Paid</h1>' }; }, typed: () => { stats.cardTyped++; return { empty: true }; } } },
  7: { home: (q, e, v = {}) => `<h1>Holly Lane Cakes</h1><p>Thank you for visiting Holly Lane Cakes! Order a cake to collect from the shop.</p><p>Fields marked * are required.</p>${e}
      <form method="post" action="request">${field('Your name *', `<input name="name" value="${esc(v.name)}">`)}${field('Email *', `<input name="email" value="${esc(v.email)}">`)}${field('Phone', '<input type="tel" name="phone">')}
      ${field('Cake *', '<select name="cake"><option value="">Choose a cake</option><option>Victoria sponge</option><option>Lemon drizzle</option></select>')}${field('Collection date', '<input type="date" name="date">')}<button>Send request</button></form>`,
    post: { request: b => { const m = missingOf(b, [['name', 'name'], ['email', 'email'], ['cake', 'cake']]); if (m.length) return { again: `<p class="err">Please fill in: ${m.join(', ')}.</p>`, values: b }; if (!okEmail(b.email)) return { again: '<p class="err">That email doesn\'t look right.</p>', values: b }; return { go: 'done' }; } },
    pages: { done: () => '<h1>Thank you</h1><p class="ok">Request received — we\'ll call you to confirm the collection time.</p>' } },
  8: { home: (q, e) => `<h1>Wren Volunteers</h1><p>Help at the community garden.</p>${e}
      <form method="post" action="join">${field('Your name', '<input name="name" required>')}${field('Email', '<input type="email" name="email" required>')}
      <fieldset><legend>When can you help?</legend><label class="tick"><input type="radio" name="when" value="weekdays" required> Weekdays</label><label class="tick"><input type="radio" name="when" value="weekends"> Weekends</label></fieldset>
      <label class="tick"><input type="checkbox" name="agree" required> I agree to be contacted about volunteering</label><label class="tick"><input type="checkbox" name="news"> Send me the monthly newsletter</label>
      ${field('Anything else?', '<textarea name="more"></textarea>')}<button>Sign up</button></form>`,
    post: { join: b => !b.name || !okEmail(b.email) || !b.when || !b.agree ? { again: '<p class="err">Please fill in every box marked as needed.</p>' } : { html: `<h1>Welcome</h1><p class="ok">Welcome aboard, ${esc(b.name)}! We'll be in touch.</p>` } } },
  9: { home: () => `<h1>Moss Clinic</h1><p>Friendly care in the village. To ask anything, <a href="mailto:desk@example.com">email the desk</a> or <a href="/healthy/9/about">read about us</a> first.</p>
      <h2>Our team</h2><div class="strip">${['Dr Ash', 'Dr Birch', 'Nurse Elm', 'Dr Hazel', 'Nurse Oak', 'Dr Rowan'].map(t => `<div class="card"><h3>${t}</h3><p>Here on weekdays.</p><a href="/healthy/9/about">More about ${t}</a></div>`).join('')}</div>`,
    nav: '<a href="/healthy/9/appointment">Book</a>',
    pages: { appointment: () => `<h1>Book an appointment</h1><form method="post" action="appointment">${field('Your name', '<input name="name" required>')}${field('Email', '<input type="email" name="email" required>')}${field('Date', '<input type="date" name="date" required>')}${field('Time', '<input type="time" name="time" required>')}
      ${field('Reason for visit', '<select name="reason"><option value="">Choose a reason</option><option>Check-up</option><option>Vaccination</option></select>')}<button>Request appointment</button></form>` },
    post: { appointment: b => !b.name || !okEmail(b.email) || !b.date || !b.time ? { again: '<p class="err">Please fill in every box.</p>', page: 'appointment' } : { html: `<h1>Booked</h1><p class="ok">Your appointment is set for ${esc(day(b.date))} at ${esc(b.time)}. We'll email a reminder.</p>` } } },
  10: { home: (q, e) => `<h1>Larch Lettings</h1><p>Find your next home. Step 1 of 2.</p>${e}
      <form method="post" action="step1">${field('Your name', '<input name="name" required>')}${field('Email', '<input type="email" name="email" required>')}<button>Next</button></form>`,
    post: { step1: b => !b.name || !okEmail(b.email) ? { again: '<p class="err">Please fill in your name and email.</p>' } : { html: `<h1>Step 2 of 2</h1><p>Thanks, ${esc(b.name)}. Now tell us what you're looking for.</p><form method="post" action="step2">${field('Bedrooms', '<select name="beds"><option>1</option><option>2</option><option>3</option></select>')}${field('Move-in date', '<input type="date" name="when">')}<button>Send enquiry</button></form>` },
      step2: () => ({ html: '<h1>Enquiry sent</h1><p class="ok">Thank you, we\'ll be in touch with homes that fit.</p>' }) } },
};

const readBody = req => new Promise(done => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => done(d)); });
async function handle(req, res) {
  const u = new URL(req.url, 'http://x');
  const send = (code, html, type = 'text/html; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(html); };
  if (u.pathname === '/healthy/stats') return send(200, JSON.stringify(stats), 'application/json');
  const m = u.pathname.match(/^\/healthy\/(\d+)(\/[\w.-]*)?$/); const n = Number(m?.[1]), site = SITES[n];
  if (!site) return send(404, 'not found', 'text/plain');
  if (!m[2]) { res.writeHead(301, { location: `/healthy/${n}/` }); return res.end(); }
  const p = m[2].slice(1), q = Object.fromEntries(u.searchParams);
  if (req.method === 'POST') {
    stats.posts++; const raw = await readBody(req);
    const b = /json/.test(req.headers['content-type'] || '') ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw));
    const fn = site.post?.[p]; if (!fn) return send(404, page(n, 'Not found', '<h1>Page not found</h1>'));
    const r = fn(b) || {};
    if (r.empty || n === 4) return send(200, '{"ok":true}', 'application/json');
    if (r.go) { res.writeHead(303, { location: r.go }); return res.end(); }
    if (r.html) return send(200, page(n, 'Done', r.html, site.nav));
    const body = r.page ? site.pages[r.page]().replace('<form', `${r.again}<form`) : site.home(q, r.again || '', r.values);
    return send(200, page(n, 'Try again', body, site.nav));
  }
  if (p === '') return send(200, page(n, 'Home', site.home(q, ''), site.nav));
  if (p === 'about') return send(200, page(n, 'About', `<h1>About ${esc(NAMES[n])}</h1><p>A small, friendly business. We have been here since 1998, and we love what we do.</p>`, site.nav));
  if (p === 'search') return send(200, page(n, 'Search', `<h1>Search</h1><p>No results for “${esc(q.q)}”.</p>`, site.nav));
  if (p === 'members') { res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'www-authenticate': 'Basic realm="members"' }); return res.end(page(n, 'Members', '<h1>Members only</h1><p>Please sign in to see this page.</p>', site.nav)); }
  if (p === 'prices.pdf') { res.writeHead(200, { 'content-type': 'application/pdf' }); return res.end('%PDF-1.4\n%%EOF\n'); }
  if (site.pages?.[p]) return send(200, page(n, p, site.pages[p](), site.nav));
  return send(404, page(n, 'Not found', '<h1>Page not found</h1>', site.nav));
}
module.exports = { handle, stats };
