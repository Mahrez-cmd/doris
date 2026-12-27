// A full site test and a recheck on the sample booking site, through the test copy, with the real model.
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
  const r = await t.run({ start: `${SHOP}/s/${key}/`, profile });
  console.log('\n--- HER REPORT ---\n' + short(summary(r)));
  console.log('impressions:', JSON.stringify(r.impressions.map(i => ({ page: short(i.path), said: i.said, error: i.error }))));
  console.log('cost:', JSON.stringify(r.cost), 'seconds', Math.round(r.ms / 1000));
  // the owner fixes the email check and the accents, then she checks again
  const site = path.join(process.env.DORIS_SITES_DATA || '/home/sprite/doris/data', 'sites', key + '.json'); const s = JSON.parse(fs.readFileSync(site, 'utf8')); s.fixes.email = true; s.fixes.accents = true; s.fixes.prices = true; fs.writeFileSync(site, JSON.stringify(s));
  console.log('\n(owner fixed: email check, accents, Prices link)');
  const rc = await t.recheck({ before: r, profile });
  console.log('--- RECHECK ---\n' + short(recheckSummary(rc.verdicts)));
  console.log('recheck cost:', JSON.stringify(rc.after.cost), 'seconds', Math.round(rc.after.ms / 1000));
  fs.mkdirSync(path.join(DATA, 'tester'), { recursive: true });
  const strip = x => JSON.parse(JSON.stringify(x, (k, v) => k === 'png' ? undefined : v));
  fs.writeFileSync(path.join(DATA, 'tester', key + '.json'), JSON.stringify({ first: strip(r), recheck: strip(rc) }, null, 1));
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
