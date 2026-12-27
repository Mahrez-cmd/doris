// The developer's side, on the test copy: links written without https://, or with a comma or bracket after them,
// and http:// that the site moves to https://, all get the same proof code for the same site; after a site test the
// "I fixed it" and "what went wrong?" buttons are on, questions are answered from that test, and a question with
// "fixed" in it is not taken as "check again". Uses the latest visitor of DATADIR (one who has had a site test).
// Usage (on the front desk): node desk/test-devpath.js PORT DATADIR
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [PORT, DATA] = [process.argv[2] || 8098, process.argv[3]];
const BASE = `http://localhost:${PORT}`, HOST = 'doris-front-desk-calqa.sprites.app';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
const checks = []; const check = (ok, what) => { checks.push(ok); console.log(ok ? 'PASS' : 'FAIL', what); };
function visitor(cookie = '') {
  const v = { cookie };
  v.req = async (p, o = {}) => { const r = await fetch(BASE + p, { ...o, redirect: 'manual', headers: { ...(o.headers || {}), cookie: v.cookie } }); const c = r.headers.get('set-cookie'); if (c) v.cookie = c.split(';')[0]; return r; };
  v.state = async () => (await v.req('/api/state')).json();
  v.chat = t => v.req('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: t }) });
  v.after = async (n, ms = 60000) => { for (let i = 0; i < ms / 1000; i++) { await nap(1000); const s = await v.state(); const m = s.messages.filter(x => x.n > n && x.from !== 'you'); if (m.length && !s.busy) return { s, m }; } return { s: await v.state(), m: [] }; };
  return v;
}
(async () => {
  // 1. links: a new visitor, their own site, written four ways
  const v = visitor(); const st = await v.state(), key = new URL(st.sampleSite.url).pathname.split('/')[2];
  const ways = [`Please test ${HOST}/s/${key}/, thanks`, `Can you look at (https://${HOST}/s/${key}/).`, `http://${HOST}/s/${key}/`, `https://${HOST}/s/${key}/`];
  const codes = [];
  for (const w of ways) { const n = (await v.state()).messages.at(-1)?.n || 0; await v.chat(w); const { m } = await v.after(n, 40000); const p = m.find(x => x.proof); codes.push(p?.proof); console.log(`  "${w.replace(key, 'KEY')}" -> ${p ? `code for ${p.proof.host.replace(key, 'KEY')}` : (m[0]?.text || 'nothing').slice(0, 120)}`); }
  check(codes.every(c => c && c.code === codes[3].code && c.host === `${HOST}/s/${key}`), 'the link without https://, with a comma, in brackets, and with http:// all get the same code for the same site');
  const n0 = (await v.state()).messages.at(-1)?.n || 0; await v.chat('What does index.html mean?'); const { m: mi } = await v.after(n0, 60000);
  check(!mi.some(x => x.proof || /can't test that address/.test(x.text)), `"index.html" in a question is not taken for a link (${(mi[0]?.text || '').slice(0, 80)})`);
  // 2. after a site test: the visitor who just had one
  const dir = path.join(DATA, 'visitors');
  const vid = fs.readdirSync(dir).map(f => [f, fs.statSync(path.join(dir, f)).mtimeMs]).sort((a, b) => b[1] - a[1]).map(x => x[0].replace('.json', '')).find(id => { const x = JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8')); return x.lastTest && x.lastKind === 'test'; });
  const t = visitor('desk_vid=' + vid); const ts = await t.state();
  check(ts.siteTest === true, 'after a site test the server says so (the buttons can switch on)');
  const b = await chromium.launch({ channel: 'chromium' }); const c = await b.newContext(); await c.addCookies([{ name: 'desk_vid', value: vid, domain: 'localhost', path: '/' }]);
  const pg = await c.newPage(); await pg.goto(BASE + '/'); await nap(3000);
  check(!(await pg.$eval('#again', e => e.disabled)) && !(await pg.$eval('#why', e => e.disabled)), '"I fixed it: try again" and "Ask: what went wrong?" are switched on');
  const testsBefore = ts.tests.mine;
  let n = ts.messages.at(-1).n; await t.chat('Have you fixed the email check?'); let r = await t.after(n);
  check(!r.m.some(x => /checking .* again/i.test(x.text)) && !r.s.busy && r.s.tests.mine === testsBefore, 'a question with "fixed" in it is not taken as "check again"');
  console.log('  her answer:', (r.m.at(-1)?.text || '(none)').slice(0, 300));
  n = r.s.messages.at(-1).n; await pg.click('#talk'); await pg.click('#why'); r = await t.after(n);
  const ans = r.m.at(-1); check(!!ans && (ans.from === 'doris' || ans.from === 'standin') && !/shop|jumper/i.test(ans.text), '"what went wrong?" is answered from the site test, not the jumper shop');
  console.log('  her answer:', (ans?.text || '(none)').slice(0, 400));
  await b.close();
  console.log('RESULT devpath', checks.every(Boolean) ? 'PASS' : 'FAIL');
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
