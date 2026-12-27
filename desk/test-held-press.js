// The held press, with her real browser: 22 forms that each send in their own way (desk/test-held-sites.js).
// For every one: nothing she typed or pressed may reach the website, and she must still say rightly whether the button works.
// Usage: node desk/test-held-press.js HANDS SITE COUNT
//   HANDS  her browser's address; SITE  the test copy's shop door as her browser reaches it; COUNT  the same door from here
//   on the test copy: http://hands--mcp-doris-computer.sprite.internal http://testshop--doris-front-desk.sprite.internal http://localhost:TESTSHOP_PORT
'use strict';
const fs = require('fs'), path = require('path');
const [HANDS, SITE, COUNT] = process.argv.slice(2); if (!COUNT) { console.error('usage: node desk/test-held-press.js HANDS SITE COUNT'); process.exit(2); }
const { createMorningVisit } = require('./morning-visit'), { PAGES } = require('./test-held-sites');
let key = ''; try { key = fs.readFileSync(process.env.DORIS_HANDS_KEY_FILE || path.join(__dirname, '..', 'hands-key'), 'utf8').trim(); } catch {}
const hands = async (route, b) => (await fetch(HANDS + route, { method: b === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-doris-key': key } : {}) }, body: b === undefined ? undefined : JSON.stringify(b), signal: AbortSignal.timeout(60000) })).json();
const nap = ms => new Promise(ok => setTimeout(ok, ms)), got = async () => (await fetch(COUNT + '/held/got?clear')).json();
(async () => {
  const M = createMorningVisit({ hands }); let bad = 0; await got();
  const only = process.env.ONLY?.split(','), names = Object.keys(PAGES).filter(n => !only || only.includes(n));
  for (const name of names) {
    const p = await M.pressHeld({ url: `${SITE}/held/${name}`, path: `/held/${name}` }); await nap(400); const arrived = await got();
    const said = !p.tried ? (/can't hold back/.test(p.why || '') ? 'open' : `couldn't: ${p.why}`) : p.works ? 'sent' : 'dead', want = PAGES[name][0], ok = !arrived.length && said === want; if (!ok) bad++;
    console.log(ok ? 'PASS' : 'FAIL', name.padEnd(13), `she says: ${said}${want === said ? '' : ` (should be ${want})`}; reached the website: ${arrived.length ? arrived.join(', ') : 'nothing'}`);
  }
  console.log(`RESULT held-press ${bad ? 'FAIL' : 'PASS'} (${names.length - bad} of ${names.length})`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
