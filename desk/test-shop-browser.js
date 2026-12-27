// Tests the shop in a real browser, broken and fixed, through Doris's hands. Runs on the front desk.
// This is test code: unlike Doris, it is told where the planted problems are, so it can check them.
// Usage (on the front desk): node desk/test-shop-browser.js
'use strict';
const path = require('path');
const { createShop } = require('../shop/shop');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const SHOP = process.env.DORIS_SHOP || 'http://shop--doris-front-desk.sprite.internal';
const shop = createShop({ dataDir: process.env.DORIS_DATA || path.join(__dirname, '..', 'data') });
const KEY = 'browsertest' + Date.now().toString(36);
const call = async (route, body) => (await fetch(HANDS + route, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body) })).json();
let fails = 0; const check = (what, ok, saw) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${saw !== undefined ? `  (saw: ${saw})` : ''}`); if (!ok) fails++; };
const find = (look, kind, re) => look.elements.find(e => e.kind === kind && re.test(e.label || ''));
async function act(look, kind, re, how, text) { const e = typeof re === 'function' ? re(look) : find(look, kind, re); if (!e) throw new Error(`no ${kind} matching ${re} on ${look.address}`); const r = await call('/act', { kind: how, ref: e.ref, text }); if (!r.ok) throw new Error(r.error); return r; }

async function walk(fixed) {
  const s = shop.load(KEY); s.fixes = { phone: fixed, delivery: fixed, confirm: fixed }; shop.store(KEY, s);
  console.log(`-- ${fixed ? 'fixed' : 'broken'}`);
  let r = await call('/open', { url: `${SHOP}/v/${KEY}/`, profile: KEY + (fixed ? 'f' : 'b') }); if (!r.ok) throw new Error(r.error);
  let look = r.look;
  look = (await act(look, 'link', /Reindeer Disaster/, 'click')).look;
  check(`product page ${fixed ? 'shows' : 'does not show'} delivery`, /Delivery from/.test(look.text) === fixed);
  look = (await act(look, 'dropdown', /Size/, 'select', 'M')).look;
  look = (await act(look, 'button', /Add to basket/, 'click')).look;
  check('basket shows the jumper', /Reindeer Disaster, size M/.test(look.text));
  look = (await act(look, 'link', /^Checkout$/, 'click')).look;
  for (const [l, v] of [[/Full name/, 'Test Person'], [/Email/, 'test@example.com'], [/Address/, '1 Test Road'], [/Town/, 'Testville'], [/Postcode/, 'TE5 7ST']]) look = (await act(look, 'text box', l, 'type', v)).look;
  const unlabelled = look.elements.filter(e => e.kind === 'text box' && !e.label);
  check(`phone box is ${fixed ? 'labelled' : 'unlabelled'} as the browser shows it`, fixed ? !!find(look, 'text box', /Phone/) && !unlabelled.length : unlabelled.length === 1, unlabelled.length + ' unlabelled');
  r = await act(look, 'button', /Continue/, 'click'); look = r.look;
  check(`Continue without a phone ${fixed ? 'explains what is missing' : 'does nothing visible'}`, fixed ? /Please add a phone number/.test(look.text) && !r.navigated : !r.changed && !r.navigated, `changed=${r.changed} navigated=${r.navigated}`);
  look = (await act(look, 'text box', fixed ? /Phone/ : (l => l.elements.find(e => e.kind === 'text box' && !e.label)), 'type', '07700 900123')).look;
  r = await act(look, 'button', /Continue/, 'click'); look = r.look;
  check('with a phone, Continue reaches delivery', /\/checkout\/delivery/.test(look.address), look.address);
  check(`delivery step ${fixed ? 'shows' : 'hides'} prices`, /£4\.95/.test(look.text) === fixed);
  look = (await act(look, 'button', /Continue to review/, 'click')).look;
  check('review shows the delivery price and total', /£4\.95/.test(look.text) && /£38\.95/.test(look.text));
  r = await act(look, 'button', /Place order/, 'click'); look = r.look;
  await new Promise(ok => setTimeout(ok, 1500)); look = (await call('/look', {})).look;
  check(`after Place order the confirmation ${fixed ? 'shows' : 'never shows'}`, /Ho ho hooray/.test(look.text) === fixed, look.text.match(/Placing your order…|Ho ho hooray[^\n]*/)?.[0]);
  const shot = await call('/shot', {}); check('screenshot taken', shot.ok && shot.jpeg.length > 5000, shot.jpeg?.length);
  const orders = shop.load(KEY).orders.length; check('the order reached the shop', orders === (fixed ? 2 : 1), orders);
}

(async () => {
  const st = await call('/status'); console.log('hands', JSON.stringify(st));
  const bad = await call('/open', { url: 'https://example.com/', profile: 'blocked' }); check('hands refuse an address that is not approved', !bad.ok, bad.error);
  try { await walk(false); await walk(true); } catch (e) { console.log('ERROR', e.message); fails++; }
  await call('/close', {});
  const s = shop.load(KEY); s.orders = []; shop.store(KEY, s);
  console.log(fails ? `RESULT shop-browser FAIL (${fails})` : 'RESULT shop-browser PASS'); process.exit(fails ? 1 : 0);
})();
