// A full site test on the jumper shop (the judges' one-press test), through the test copy, with the real model.
// Usage (on the front desk): node desk/test-tester-full.js
'use strict';
const fs = require('fs'), path = require('path');
const { createSiteTester, summary, recheckSummary } = require('./tester');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const SHOP = process.env.DORIS_SHOP || 'http://testshop--doris-front-desk.sprite.internal';
const DATA = process.env.DORIS_DATA || '/home/sprite/doris/data-test';
const hands = async (p, body, ms = 180000) => { const r = await fetch(HANDS + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return r.json(); };
const short = s => String(s).replace(/\/s\/[\w]+/g, '');
(async () => {
  const key = 'full' + Date.now().toString(36), profile = 'tester-' + key;
  const t = createSiteTester({ hands, log: e => console.log(JSON.stringify(e)) });
  const r = await t.run({ start: `${SHOP}/v/${key}/`, profile });
  console.log('\n--- HER REPORT ---\n' + short(summary(r)));
  console.log('impressions:', JSON.stringify(r.impressions.map(i => ({ page: short(i.path), said: i.said, error: i.error }))));
  console.log('cost:', JSON.stringify(r.cost), 'seconds', Math.round(r.ms / 1000));
  process.exit(0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
