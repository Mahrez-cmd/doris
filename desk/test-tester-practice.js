// A blind site test on the public practice site (Testsmith's Toolshop), test copy only. Doris never sees the
// makers' bug list. Few submits (the site's database is shared), invented details, pages only.
// Usage (on the front desk): DORIS_PRACTICE=1 node desk/test-tester-practice.js https://with-bugs.practicesoftwaretesting.com/
'use strict';
const fs = require('fs'), path = require('path');
const { createSiteTester, summary } = require('./tester');
const safety = require('./tester-safety');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const DATA = process.env.DORIS_DATA || '/home/sprite/doris/data-test';
const hands = async (p, body, ms = 180000) => { const r = await fetch(HANDS + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return r.json(); };
(async () => {
  const start = process.argv[2];
  const ok = await safety.proven({ url: start, visitor: 'test-copy', secret: 'unused-for-practice' });
  console.log('allowed?', JSON.stringify(ok)); if (!ok.ok) process.exit(1);
  const key = 'practice' + Date.now().toString(36);
  const t = createSiteTester({ hands, log: e => console.log(JSON.stringify(e)) });
  const r = await t.run({ start, profile: 'tester-' + key, site: ok.host, scope: new URL(start).pathname.replace(/\/?$/, ''), tries: ['normal', 'empty', 'email', 'accents'], maxPages: 8 });
  console.log('\n--- HER REPORT ---\n' + summary(r));
  console.log('pages:', r.pages.map(p => `${p.path} ${p.status} ${p.ms}ms${p.form ? ' form' : ''}${p.login ? ' login' : ''}`).join(' | '));
  console.log('impressions:', JSON.stringify(r.impressions));
  console.log('cost:', JSON.stringify(r.cost), 'seconds', Math.round(r.ms / 1000));
  fs.mkdirSync(path.join(DATA, 'tester'), { recursive: true });
  const out = path.join(DATA, 'tester', key + '.json');
  fs.writeFileSync(out, JSON.stringify(r, (k, v) => k === 'png' ? undefined : v, 1)); console.log('saved', out);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
