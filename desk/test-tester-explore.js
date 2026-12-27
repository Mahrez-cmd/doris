// Tries the explorer on the sample booking site through the test copy. Usage (on the front desk): node desk/test-tester-explore.js
'use strict';
const { explore, findings } = require('./tester-explore');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const SHOP = process.env.DORIS_SHOP || 'http://testshop--doris-front-desk.sprite.internal';
const hands = async (p, body, ms = 180000) => { const r = await fetch(HANDS + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return r.json(); };
(async () => {
  const key = 'explore' + Date.now().toString(36), t0 = Date.now();
  const ex = await explore({ hands, start: `${SHOP}/s/${key}/`, profile: 'tester-' + key, log: e => console.log(JSON.stringify(e)) });
  console.log('pages:', ex.pages.map(p => `${p.path.replace(/^\/s\/[\w]+/, '')} ${p.status} ${p.ms}ms${p.form ? ' (form)' : ''}`).join(' | '));
  for (const f of findings(ex)) console.log(` - [${f.severity}] ${f.what}  | where: ${f.where.replace(/^\/s\/[\w]+/, '')} | repeat: ${f.repeat.replace(/\/s\/[\w]+/g, '')}${f.png ? ' | picture' : ''}`);
  console.log('took', Math.round((Date.now() - t0) / 1000), 's');
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
