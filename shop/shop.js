// Jolly Jumpers: a small Christmas jumper shop with three planted problems.
// Each visitor gets their own copy of the shop under /v/<key>/, with their own fixes.
//
// The planted problems (each one can be switched off on the shopkeeper panel):
//   phone    - the details step has an unlabelled phone field, and "Continue" silently does nothing until it is filled
//   delivery - the delivery price only appears at the very last step
//   confirm  - after "Place order" the confirmation never shows, only a spinner
//
// The shop keeps the basket and the checkout details in the customer's own cookies,
// so a browser that is rewound gets exactly the shop it had. Orders are kept here.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const FIXES = {
  phone: 'Label the phone field and say what is missing',
  delivery: 'Show the delivery price before the last step',
  confirm: 'Show the order confirmation',
};
const JUMPERS = [
  { slug: 'reindeer-disaster', name: 'The Reindeer Disaster', price: 34, colour: '#c8102e', trim: '#1b7f3b', motif: 'reindeer', blurb: 'Knitted by someone who has heard of reindeer but never seen one. Antlers: plentiful.' },
  { slug: 'sprout-sensation', name: 'The Sprout Sensation', price: 29, colour: '#2e8b3e', trim: '#f4d03f', motif: 'sprout', blurb: 'A celebration of the vegetable everybody pretends to like. Smells faintly festive.' },
  { slug: 'tinsel-tornado', name: 'The Tinsel Tornado', price: 39, colour: '#1f3a93', trim: '#e5e5e5', motif: 'tinsel', blurb: 'Contains roughly a mile of tinsel. Not recommended near candles, cats or open plan offices.' },
];
const SIZES = ['S', 'M', 'L', 'XL'];
const DELIVERY = { standard: { name: 'Standard (3 to 5 days)', price: 4.95 }, express: { name: 'Express (next working day)', price: 9.95 } };
const money = n => '£' + n.toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function createShop({ dataDir }) {
  const dir = path.join(dataDir, 'shops'); fs.mkdirSync(dir, { recursive: true });
  const file = key => path.join(dir, key.replace(/[^\w-]/g, '') + '.json');
  const load = key => { try { return JSON.parse(fs.readFileSync(file(key), 'utf8')); } catch { return { fixes: { phone: false, delivery: false, confirm: false }, orders: [], created: new Date().toISOString() }; } };
  const store = (key, s) => { const f = file(key); fs.writeFileSync(f + '.tmp', JSON.stringify(s, null, 1)); fs.renameSync(f + '.tmp', f); };

  function cookies(req) {
    return Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
  }
  const readJson = (v, d) => { try { return JSON.parse(v); } catch { return d; } };
  const body = req => new Promise(done => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => done(d)); });

  // mount: { base: '/shop/v/KEY' or '/v/KEY', key, keeper: whether the shopkeeper panel is reachable here }
  async function handle(req, res, mount) {
    const { base, key } = mount;
    const url = new URL(req.url, 'http://x');
    const p = url.pathname.slice(base.length) || '/';
    const state = load(key), fix = state.fixes;
    const ck = cookies(req);
    const basket = readJson(ck.jj_basket, []).filter(l => JUMPERS.some(j => j.slug === l.slug) && SIZES.includes(l.size)).slice(0, 10);
    const details = readJson(ck.jj_details, null);
    const ship = DELIVERY[ck.jj_delivery] ? ck.jj_delivery : null;
    const customer = readJson(ck.jj_customer, null);
    const cookie = (n, v, maxAge = 60 * 60 * 24 * 30) => `${n}=${encodeURIComponent(v)}; Path=${base}; Max-Age=${maxAge}; SameSite=Lax`;
    const send = (code, html, headers = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(html); };
    const go = (to, headers = {}) => { res.writeHead(303, { location: base + to, 'cache-control': 'no-store', ...headers }); res.end(); };
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
    const subtotal = basket.reduce((t, l) => t + JUMPERS.find(j => j.slug === l.slug).price * l.qty, 0);
    const count = basket.reduce((t, l) => t + l.qty, 0);
    const page = (title, inner, script = '') => send(200, layout({ base, title, inner, script, count }));

    if (req.method === 'POST') {
      const form = new URLSearchParams(await body(req));
      if (p === '/basket/add') {
        const slug = form.get('slug'), size = form.get('size');
        if (!JUMPERS.some(j => j.slug === slug)) return go('/');
        if (!SIZES.includes(size)) return go(`/p/${slug}?nosize=1`);
        const b = basket.slice(); const l = b.find(x => x.slug === slug && x.size === size); if (l) l.qty = Math.min(l.qty + 1, 5); else b.push({ slug, size, qty: 1 });
        return go('/basket?added=1', { 'set-cookie': cookie('jj_basket', JSON.stringify(b)) });
      }
      if (p === '/basket/remove') { const i = Number(form.get('line')); const b = basket.filter((_, n) => n !== i); return go('/basket', { 'set-cookie': cookie('jj_basket', JSON.stringify(b)) }); }
      if (p === '/checkout/details') {
        const d = {}; for (const f of ['name', 'email', 'address', 'town', 'postcode', 'tel']) d[f] = (form.get(f) || '').trim().slice(0, 80);
        if (!d.name || !d.email || !d.address || !d.town || !d.postcode || !d.tel) return go('/checkout/details');
        return go('/checkout/delivery', { 'set-cookie': cookie('jj_details', JSON.stringify(d)) });
      }
      if (p === '/checkout/delivery') { const s = form.get('delivery'); if (!DELIVERY[s]) return go('/checkout/delivery'); return go('/checkout/review', { 'set-cookie': cookie('jj_delivery', s) }); }
      if (p === '/checkout/place') {
        if (!basket.length || !details || !ship) return json(400, { error: 'Your basket or details are missing.' });
        const id = 'JJ-' + crypto.randomInt(1000, 9999);
        const cid = customer?.id || crypto.randomBytes(6).toString('hex');
        const total = subtotal + DELIVERY[ship].price;
        state.orders.push({ id, cid, at: new Date().toISOString(), lines: basket, delivery: ship, total, name: details.name });
        state.orders = state.orders.slice(-50); store(key, state);
        res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': [cookie('jj_basket', '[]'), cookie('jj_customer', JSON.stringify({ id: cid, name: details.name.split(' ')[0] }), 60 * 60 * 24 * 365)] });
        return res.end(JSON.stringify({ ok: true, id, total: money(total) }));
      }
      if (p === '/keeper' && mount.keeper) {
        const f = form.get('fix'); if (f in FIXES) { fix[f] = form.get('on') === '1'; store(key, state); }
        if (form.get('reset') === 'orders') { state.orders = []; store(key, state); }
        return mount.keeperJson ? json(200, { fixes: fix }) : go('/keeper');
      }
      return send(404, 'Not found');
    }

    if (p === '/' ) {
      const last = customer && state.orders.filter(o => o.cid === customer.id).at(-1);
      const hello = customer ? `<div class="hello">Welcome back, ${esc(customer.name)}!${last ? ` Your last order was <b>${esc(last.id)}</b> on ${esc(last.at.slice(0, 10))}.` : ''}</div>` : '';
      return page('Jolly Jumpers', `${hello}
        <section class="hero"><h1>Jolly Jumpers</h1><p>Christmas jumpers so loud your neighbours will hear them.</p></section>
        <div class="grid">${JUMPERS.map(j => `<a class="card" href="${base}/p/${j.slug}">${jumperSvg(j, 150)}<h2>${esc(j.name)}</h2><p class="price">${money(j.price)}</p><span class="btn">View jumper</span></a>`).join('')}</div>`);
    }
    if (p.startsWith('/p/')) {
      const j = JUMPERS.find(x => x.slug === p.slice(3)); if (!j) return send(404, layout({ base, title: 'Not found', inner: '<h1>That jumper has escaped.</h1>', count }));
      return page(j.name, `<div class="product">${jumperSvg(j, 260)}<div><h1>${esc(j.name)}</h1><p class="price">${money(j.price)}</p><p>${esc(j.blurb)}</p>
        ${fix.delivery ? `<p class="note">Delivery from ${money(DELIVERY.standard.price)}, shown in your basket before you pay.</p>` : ''}
        <form method="post" action="${base}/basket/add"><input type="hidden" name="slug" value="${j.slug}">
        <label for="size">Size</label> <select id="size" name="size"><option value="">Choose a size</option>${SIZES.map(s => `<option>${s}</option>`).join('')}</select>
        ${url.searchParams.get('nosize') ? '<p class="err">Please choose a size first.</p>' : ''}
        <p><button class="btn" type="submit">Add to basket</button></p></form></div></div>`);
    }
    if (p === '/basket') {
      const del = DELIVERY.standard.price;
      const lines = basket.map((l, i) => { const j = JUMPERS.find(x => x.slug === l.slug); return `<tr><td>${esc(j.name)}, size ${l.size}</td><td>${l.qty}</td><td>${money(j.price * l.qty)}</td><td><form method="post" action="${base}/basket/remove"><input type="hidden" name="line" value="${i}"><button class="link" type="submit">Remove</button></form></td></tr>`; }).join('');
      return page('Your basket', `<h1>Your basket</h1>${url.searchParams.get('added') ? '<p class="ok">Added to your basket.</p>' : ''}
        ${basket.length ? `<table class="lines"><tr><th>Jumper</th><th>Qty</th><th>Price</th><th></th></tr>${lines}</table>
        ${fix.delivery ? `<p>Subtotal: ${money(subtotal)}<br>Delivery: from ${money(del)}<br><b>Total: from ${money(subtotal + del)}</b></p>` : `<p><b>Total: ${money(subtotal)}</b></p>`}
        <p><a class="btn" href="${base}/checkout/details">Checkout</a> <a href="${base}/">Keep shopping</a></p>` : `<p>Your basket is empty. <a href="${base}/">Find a jumper</a>.</p>`}`);
    }
    if (p.startsWith('/checkout/') && !basket.length) return go('/basket');
    if (p === '/checkout/details') {
      const d = details || {};
      const field = (n, label, type = 'text') => `<p><label for="${n}">${label}</label><br><input id="${n}" name="${n}" type="${type}" value="${esc(d[n])}"></p>`;
      const tel = fix.phone
        ? `<p><label for="tel">Phone number (the courier texts you on the day)</label><br><input id="tel" name="tel" type="tel" value="${esc(d.tel)}"></p>`
        : `<p><input name="tel" type="tel" value="${esc(d.tel)}" style="width:6em"></p>`;
      return page('Your details', `${steps(1)}<h1>Your details</h1><form id="details" method="post" action="${base}/checkout/details">
        ${field('name', 'Full name')}${field('email', 'Email', 'email')}${field('address', 'Address')}${field('town', 'Town')}${field('postcode', 'Postcode')}${tel}
        <p id="problem" class="err" role="alert"></p><p><button class="btn" id="continue" type="button">Continue</button></p></form>`,
        `document.getElementById('continue').onclick = function () {
          var f = document.getElementById('details'), missing = [];
          ${JSON.stringify([['name', 'your full name'], ['email', 'your email'], ['address', 'your address'], ['town', 'your town'], ['postcode', 'your postcode'], ['tel', 'a phone number']])}.forEach(function (x) { if (!f.elements[x[0]].value.trim()) missing.push(x[1]); });
          if (missing.length) { ${fix.phone ? `document.getElementById('problem').textContent = 'Please add ' + missing.join(', ') + '.';` : ''} return; }
          f.submit();
        };`);
    }
    if (p === '/checkout/delivery') {
      if (!details) return go('/checkout/details');
      return page('Delivery', `${steps(2)}<h1>Delivery</h1><form method="post" action="${base}/checkout/delivery">
        ${Object.entries(DELIVERY).map(([k, v], i) => `<p><label><input type="radio" name="delivery" value="${k}" ${ship === k || (!ship && i === 0) ? 'checked' : ''}> ${v.name}${fix.delivery ? `, ${money(v.price)}` : ''}</label></p>`).join('')}
        <p><button class="btn" type="submit">Continue to review</button></p></form>`);
    }
    if (p === '/checkout/review') {
      if (!details) return go('/checkout/details'); if (!ship) return go('/checkout/delivery');
      const d = DELIVERY[ship];
      return page('Review and pay', `${steps(3)}<h1>Review and pay</h1>
        <table class="lines">${basket.map(l => { const j = JUMPERS.find(x => x.slug === l.slug); return `<tr><td>${esc(j.name)}, size ${l.size} x ${l.qty}</td><td>${money(j.price * l.qty)}</td></tr>`; }).join('')}
        <tr><td>Delivery: ${esc(d.name)}</td><td>${money(d.price)}</td></tr><tr><th>Total</th><th>${money(subtotal + d.price)}</th></tr></table>
        <p>Sending to ${esc(details.name)}, ${esc(details.address)}, ${esc(details.town)} ${esc(details.postcode)}.</p>
        <p class="note">Payment: pay on delivery. This is a demonstration shop: no money is taken and nothing is posted.</p>
        <div id="placing"><button class="btn" id="place" type="button">Place order</button></div>`,
        `document.getElementById('place').onclick = function () {
          var box = document.getElementById('placing');
          box.innerHTML = '<p class="spin">Placing your order&hellip;</p>';
          fetch(${JSON.stringify(base + '/checkout/place')}, { method: 'POST' }).then(function (r) { return r.json(); }).then(function (o) {
            ${fix.confirm ? `if (o.ok) box.innerHTML = '<div class="done"><h2>Ho ho hooray, it is ordered!</h2><p>Your order number is <b>' + o.id + '</b>. Total ' + o.total + ', paid on delivery.</p><p><a href="${base}/">Back to the shop</a></p></div>';
            else box.innerHTML = '<p class="err">' + (o.error || 'Something went wrong.') + '</p>';` : `window.lastOrder = o;`}
          });
        };`);
    }
    if (p === '/keeper' && mount.keeper) {
      return page('Shopkeeper panel', `<h1>Shopkeeper panel</h1><p>Fix the shop one switch at a time. Only your copy of the shop changes.</p>
        ${Object.entries(FIXES).map(([k, v]) => `<form method="post" action="${base}/keeper" class="switch"><input type="hidden" name="fix" value="${k}"><input type="hidden" name="on" value="${fix[k] ? 0 : 1}"><button class="btn ${fix[k] ? '' : 'broken'}" type="submit">${fix[k] ? 'Fixed' : 'Broken'}</button> ${esc(v)}</form>`).join('')}
        <p>Orders so far: ${state.orders.length}</p>`);
    }
    return send(404, layout({ base, title: 'Not found', inner: '<h1>Page not found</h1>', count }));
  }

  return { handle, load, store, FIXES };
}

function steps(n) {
  return `<ol class="steps">${['Your details', 'Delivery', 'Review and pay'].map((s, i) => `<li class="${i + 1 === n ? 'now' : ''}">${s}</li>`).join('')}</ol>`;
}

function layout({ base, title, inner, script, count }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | Jolly Jumpers</title>
<style>
body{margin:0;font:17px/1.5 Georgia,serif;background:#fff8ee;color:#2b1d14}
header{background:repeating-linear-gradient(45deg,#c8102e 0 18px,#fff 18px 36px);padding:10px 16px}
header div{background:#fff8ee;display:flex;justify-content:space-between;align-items:center;padding:8px 14px;border-radius:10px}
header a{color:#1b7f3b;font-weight:bold;text-decoration:none}
main{max-width:760px;margin:0 auto;padding:16px}
h1{color:#c8102e;margin:.4em 0}
.hero{text-align:center}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}
.card{display:block;background:#fff;border:3px dashed #1b7f3b;border-radius:14px;padding:12px;text-align:center;color:inherit;text-decoration:none}
.card h2{font-size:1.1em;margin:.3em 0}
.price{font-size:1.3em;font-weight:bold;color:#1b7f3b}
.product{display:flex;gap:20px;flex-wrap:wrap}
.btn{display:inline-block;background:#1b7f3b;color:#fff;border:0;border-radius:8px;padding:10px 18px;font:inherit;font-weight:bold;cursor:pointer;text-decoration:none}
.btn.broken{background:#c8102e}
.link{background:none;border:0;color:#c8102e;text-decoration:underline;font:inherit;cursor:pointer}
input,select{font:inherit;padding:6px 8px;border:2px solid #b99;border-radius:6px;max-width:100%}
.lines{border-collapse:collapse;width:100%;margin:10px 0}.lines td,.lines th{border-bottom:1px solid #dcc;padding:6px;text-align:left}
.steps{display:flex;gap:12px;list-style:none;padding:0;font-size:.9em;color:#876}.steps .now{color:#c8102e;font-weight:bold}
.err{color:#b00020;font-weight:bold}.ok{color:#1b7f3b;font-weight:bold}.note{background:#fff3c4;padding:6px 10px;border-radius:6px}
.hello{background:#e8f6ea;border:2px solid #1b7f3b;padding:8px 12px;border-radius:8px}
.done{background:#e8f6ea;border:3px solid #1b7f3b;padding:10px 16px;border-radius:12px}
.spin{font-style:italic;color:#876}
.switch{margin:10px 0}
footer{text-align:center;font-size:.8em;color:#876;padding:20px}
</style></head><body><header><div><a href="${base}/">Jolly Jumpers</a><a href="${base}/basket">Basket (${count})</a></div></header>
<main>${inner}</main><footer>Jolly Jumpers is a pretend shop for testing. Nothing here is for sale.</footer>
${script ? `<script>${script}</script>` : ''}</body></html>`;
}

function jumperSvg(j, size) {
  const motif = {
    reindeer: `<g fill="#7a4a24"><ellipse cx="100" cy="112" rx="22" ry="17"/><circle cx="100" cy="92" r="12"/></g><g stroke="#7a4a24" stroke-width="4" fill="none"><path d="M92 84 l-12 -16 m6 8 l-10 0 M108 84 l12 -16 m-6 8 l10 0"/></g><circle cx="100" cy="97" r="4" fill="#ff2222"/>`,
    sprout: `<g><circle cx="100" cy="105" r="22" fill="#6fbf4a" stroke="#2e6b1f" stroke-width="3"/><path d="M84 100 q16 -14 32 0 M86 112 q14 -10 28 0" stroke="#2e6b1f" stroke-width="3" fill="none"/></g>`,
    tinsel: `<g stroke="#e5c100" stroke-width="5" fill="none"><path d="M60 90 q20 20 40 0 t40 0"/><path d="M60 115 q20 20 40 0 t40 0" stroke="#e5e5e5"/></g><polygon points="100,70 105,82 118,82 108,90 112,102 100,95 88,102 92,90 82,82 95,82" fill="#f4d03f"/>`,
  }[j.motif];
  return `<svg viewBox="0 0 200 180" width="${size}" height="${size * 0.9}" role="img" aria-label="${esc(j.name)}">
<path d="M60 20 L40 30 L10 70 L30 85 L45 65 L45 170 L155 170 L155 65 L170 85 L190 70 L160 30 L140 20 Q100 45 60 20 Z" fill="${j.colour}" stroke="#2b1d14" stroke-width="3"/>
<path d="M45 150 L155 150 M45 160 L155 160" stroke="${j.trim}" stroke-width="5" stroke-dasharray="8 6"/>
<path d="M60 20 Q100 45 140 20" stroke="${j.trim}" stroke-width="6" fill="none"/>${motif}</svg>`;
}

module.exports = { createShop, FIXES, JUMPERS };
