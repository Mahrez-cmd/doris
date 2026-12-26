// Server-side test of the shop, broken and fixed. The browser-side behaviour (the silent
// Continue button, the missing confirmation) is tested in a real browser by test-browser.js.
// Usage: node shop/test-http.js
'use strict';
const http = require('http'), os = require('os'), fs = require('fs'), path = require('path');
const { createShop } = require('./shop');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jj-'));
const shop = createShop({ dataDir });
const KEY = 'testkey';
const server = http.createServer((req, res) => shop.handle(req, res, { base: '/v/' + KEY, key: KEY, keeper: true })).listen(0);
const port = () => server.address().port;
let jar = {};
async function get(p, opts = {}) {
  const r = await fetch(`http://127.0.0.1:${port()}/v/${KEY}${p}`, { redirect: 'manual', ...opts, headers: { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(opts.headers || {}) } });
  for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
}
const post = (p, form) => get(p, { method: 'POST', body: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
let fails = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++; };

async function walk(label, fixed) {
  jar = {};
  for (const f of ['phone', 'delivery', 'confirm']) await post('/keeper', { fix: f, on: fixed ? '1' : '0' });
  console.log(`-- ${label}`);
  check('home page lists three jumpers', ((await get('/')).text.match(/class="card"/g) || []).length === 3);
  const prod = await get('/p/reindeer-disaster');
  check(`product page ${fixed ? 'shows' : 'hides'} the delivery price`, /Delivery from/.test(prod.text) === fixed);
  check('adding without a size asks for one', (await post('/basket/add', { slug: 'reindeer-disaster', size: '' })).location.includes('nosize=1'));
  await post('/basket/add', { slug: 'reindeer-disaster', size: 'M' });
  const basket = await get('/basket');
  check('basket has the jumper', /The Reindeer Disaster, size M/.test(basket.text));
  check(`basket ${fixed ? 'shows' : 'hides'} delivery`, /Delivery: from/.test(basket.text) === fixed);
  const det = await get('/checkout/details');
  check(`phone field is ${fixed ? 'labelled' : 'unlabelled'}`, /<label for="tel">/.test(det.text) === fixed);
  check(`Continue ${fixed ? 'explains' : 'is silent about'} what is missing`, /textContent = 'Please add/.test(det.text) === fixed);
  check('server refuses details without a phone', (await post('/checkout/details', { name: 'Ann Test', email: 'a@example.com', address: '1 Road', town: 'Town', postcode: 'AB1 2CD' })).location.endsWith('/checkout/details'));
  check('details with a phone go to delivery', (await post('/checkout/details', { name: 'Ann Test', email: 'a@example.com', address: '1 Road', town: 'Town', postcode: 'AB1 2CD', tel: '07700900123' })).location.endsWith('/checkout/delivery'));
  const del = await get('/checkout/delivery');
  check(`delivery step ${fixed ? 'shows' : 'hides'} prices`, /£4\.95/.test(del.text) === fixed);
  await post('/checkout/delivery', { delivery: 'standard' });
  const rev = await get('/checkout/review');
  check('review shows delivery and total', /£4\.95/.test(rev.text) && /£38\.95/.test(rev.text));
  check(`review page ${fixed ? 'shows' : 'never shows'} a confirmation`, /Ho ho hooray/.test(rev.text) === fixed);
  const placed = JSON.parse((await post('/checkout/place', {})).text);
  check('order is placed on the server', placed.ok && /^JJ-\d{4}$/.test(placed.id));
  check('shop remembers the customer afterwards', /Welcome back, Ann!/.test((await get('/')).text));
}

(async () => {
  await walk('broken', false);
  await walk('fixed', true);
  const other = createShop({ dataDir }).load('someoneelse');
  check("another visitor's shop is still broken", !other.fixes.phone && !other.fixes.delivery && !other.fixes.confirm);
  check('the internal mount has no shopkeeper panel', await new Promise(done => {
    const s2 = http.createServer((req, res) => shop.handle(req, res, { base: '/v/' + KEY, key: KEY, keeper: false })).listen(0, async () => {
      const r = await fetch(`http://127.0.0.1:${s2.address().port}/v/${KEY}/keeper`); s2.close(); done(r.status === 404);
    });
  }));
  server.close(); fs.rmSync(dataDir, { recursive: true, force: true });
  console.log(fails ? `RESULT shop-http FAIL (${fails})` : 'RESULT shop-http PASS'); process.exit(fails ? 1 : 0);
})();
