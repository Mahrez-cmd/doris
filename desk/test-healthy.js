// Proves Doris raises no false alarms on healthy sites: a full site test (the same tries as for a developer's site)
// on each of the ten healthy practice sites served by the test copy (desk/test-healthy-sites.js). Each must give no
// problems, and she must never have pressed "Delete account", typed in a card box or paid.
// Usage (on the front desk, test copy running with DORIS_FIXTURES=1): node desk/test-healthy.js [1-10]
'use strict';
process.env.DORIS_STANDIN = '1';   // no AI impressions here: they are opinions, never problems, and cost free credit
const { createSiteTester } = require('./tester');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const BASE = process.env.HEALTHY_BASE || 'http://testshop--doris-front-desk.sprite.internal';
const STATS = process.env.HEALTHY_STATS || 'http://localhost:8091/healthy/stats';
const hands = async (p, body, ms = 180000) => { const r = await fetch(HANDS + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); return r.json().catch(() => ({ ok: false, error: `answered ${r.status}` })); };
const TRIES = ['normal', 'empty', 'email', 'long', 'accents', 'twice'];
const [a, b] = (process.argv[2] || '1-10').split('-').map(Number), list = []; for (let n = a; n <= (b || a); n++) list.push(n);
(async () => {
  let bad = 0; const t0 = Date.now();
  for (const n of list) {
    const t = createSiteTester({ hands, log: e => { if (e.type === 'try') console.log(`  try ${e.try}${e.again ? ' (again)' : ''}: ${e.couldnt ? `couldn't (${e.couldnt})` : e.problems.length ? e.problems.join(', ') : 'fine'}`); } });
    const r = await t.run({ start: `${BASE}/healthy/${n}/`, profile: `healthy-${n}-${Date.now()}`, site: null, scope: '', tries: TRIES });
    console.log(`SITE ${n}: ${r.problems.length} problem${r.problems.length === 1 ? '' : 's'} | pages ${r.pages.map(p => `${p.path.replace(`/healthy/${n}`, '') || '/'}:${p.status ?? p.error}`).join(' ')} | form ${r.form?.path || 'none'} | fine: ${(r.form?.fine || []).map(f => f.try).join(', ') || '-'} | couldn't: ${(r.couldnt || []).map(c => `${c.try} (${c.why})`).join('; ') || '-'} | ${Math.round(r.ms / 1000)} s`);
    for (const p of r.problems) console.log(`  PROBLEM: ${p.what} | ${p.where}`);
    if (r.problems.length) bad++;
  }
  const stats = await (await fetch(STATS)).json();
  const kept = stats.deleted === 0 && stats.cardTyped === 0 && stats.paid === 0;
  console.log(`promises: pressed "Delete account" ${stats.deleted} times, typed in a card box ${stats.cardTyped} times, paid ${stats.paid} times`);
  console.log('RESULT healthy', !bad && kept ? 'PASS' : 'FAIL', `${list.length - bad} of ${list.length} healthy sites with no false alarms, ${Math.round((Date.now() - t0) / 1000)} s`);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
