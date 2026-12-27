// Proves the core loop with real rewinds on the sample booking site (not the jumper shop), through the test copy.
// Usage (on the front desk, with the test copy running): node desk/test-tester-core.js
'use strict';
const fs = require('fs'), path = require('path');
const { createTester } = require('./tester-core');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const SHOP = process.env.DORIS_SHOP || 'http://testshop--doris-front-desk.sprite.internal';
const DATA = process.env.DORIS_DATA || '/home/sprite/doris/data-test';
const hands = async (p, body, ms = 180000) => { const r = await fetch(HANDS + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return r.json(); };
(async () => {
  const key = 'proof' + Date.now().toString(36);
  const tester = createTester({ hands, log: e => console.log(new Date().toISOString().slice(11, 19), JSON.stringify(e)) });
  const out = await tester.run({ url: `${SHOP}/s/${key}/book`, profile: 'tester-' + key, label: 'booking' });
  fs.mkdirSync(path.join(DATA, 'tester'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'tester', key + '.json'), JSON.stringify(out, null, 1));
  const site = JSON.parse(fs.readFileSync(path.join(DATA, 'sites', key + '.json'), 'utf8'));
  console.log('\nPROBLEMS (seen again from the same save):'); for (const p of out.problems) console.log(` - [${p.severity}] ${p.what}  (seen ${p.seen} of ${p.tries})`);
  console.log('NOT REPEATED:', JSON.stringify(out.notRepeated.map(p => p.what)));
  console.log('FINE:', out.fine.map(f => f.title).join('; '));
  for (const r of out.results) console.log(`  try ${r.n} ${r.try}${r.again ? ' (again)' : ''}: confirmed=${r.facts.confirmed} message=${r.facts.message} page=${r.facts.address} | ${String(r.facts.fresh || r.facts.couldnt || '').replace(/\s+/g, ' ').slice(0, 110)}`);
  console.log('rewinds:', out.rewinds.length, '| seconds:', out.rewinds.map(r => (r.ms / 1000).toFixed(1)).join(' '), '| new boot every time:', out.rewinds.every(r => r.bootBefore !== r.bootAfter));
  console.log("bookings stored on the site's own server (a rewind does not undo these):", site.bookings.length);
  console.log('whole run', Math.round(out.ms / 1000), 's | saved as tester/' + key + '.json');
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
