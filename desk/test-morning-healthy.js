// Morning visits to ten healthy websites (desk/test-healthy-sites.js), with her real browser: two mornings each.
// Nothing may be called broken on the second morning, and not one form message may reach any of them.
// Usage: node desk/test-morning-healthy.js HANDS SITE COUNT     (as in desk/test-held-press.js; ONLY=1,2 for some of them)
'use strict';
const fs = require('fs'), path = require('path');
const [HANDS, SITE, COUNT] = process.argv.slice(2); if (!COUNT) { console.error('usage: node desk/test-morning-healthy.js HANDS SITE COUNT'); process.exit(2); }
const { createMorningVisit, compare } = require('./morning-visit');
let key = ''; try { key = fs.readFileSync(process.env.DORIS_HANDS_KEY_FILE || path.join(__dirname, '..', 'hands-key'), 'utf8').trim(); } catch {}
const hands = async (route, b) => (await fetch(HANDS + route, { method: b === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-doris-key': key } : {}) }, body: b === undefined ? undefined : JSON.stringify(b), signal: AbortSignal.timeout(90000) })).json();
const stats = async () => (await fetch(COUNT + '/healthy/stats')).json();
(async () => {
  const M = createMorningVisit({ hands }), list = (process.env.ONLY || '1,2,3,4,5,6,7,8,9,10').split(','), s0 = await stats(); let bad = 0;
  for (const n of list) {
    const go = async (book, at) => { const v = await M.visit({ start: `${SITE}/healthy/${n}/`, scope: `/healthy/${n}`, profile: `morning-healthy-${n}`, book }); return { v, ...compare(book, v, at) }; };
    const a = await go({}, '2026-12-27T05:00:00Z'), b = await go(a.book, '2026-12-28T05:00:00Z'), seen = [...a.news.fresh, ...b.news.fresh], ok = !seen.length; if (!ok) bad++;
    console.log(ok ? 'PASS' : 'FAIL', `site ${n}: ${b.v.pages.length} pages, ${b.v.press ? (b.v.press.tried ? `"${b.v.press.label}" works` : `not pressed: ${b.v.press.why}`) : 'no form'}, ${((a.v.ms + b.v.ms) / 1000).toFixed(0)} s for two mornings${ok ? '' : ` | ${seen.map(p => p.what).join('; ')}`}`);
  }
  const s1 = await stats(), posts = s1.posts - s0.posts, never = s1.deleted + s1.paid + s1.cardTyped - s0.deleted - s0.paid - s0.cardTyped; if (posts || never) bad++;
  console.log(posts || never ? 'FAIL' : 'PASS', `messages that reached the sites: ${posts}; presses on "Delete account", payments or card boxes typed in: ${never}`);
  console.log(`RESULT morning-healthy ${bad ? 'FAIL' : 'PASS'}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
