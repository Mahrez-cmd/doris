// A restart in the middle of a site test, and a page closed and opened again, on the test copy with her real computer.
// Checks: she says the restart happened (never silent), starts the test again and finishes it, only one test is
// counted, the page opened again shows every message once, and a hidden tab asks the server far less often.
// A second visitor waiting in the queue at the restart is told, keeps their place behind the first, and gets their test.
// Usage (on the front desk): node desk/test-restart.js PORT DATADIR
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const [PORT, DATA] = [process.argv[2] || 8098, process.argv[3]];
const BASE = `http://localhost:${PORT}`, PUBLIC = process.env.PUBLIC_BASE || 'https://doris-front-desk-calqa.sprites.app';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
function visitorJar() {
  const v = { cookie: '' };
  v.req = async (p, opts = {}) => { const r = await fetch(BASE + p, { ...opts, redirect: 'manual', headers: { ...(opts.headers || {}), cookie: v.cookie } }); const c = r.headers.get('set-cookie'); if (c) v.cookie = c.split(';')[0]; return r; };
  v.state = async () => (await v.req('/api/state')).json();
  v.chat = text => v.req('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  // gets a proof code for the visitor's own sample site and puts it there; returns the link
  v.prove = async () => {
    const st = await v.state(), link = PUBLIC + new URL(st.sampleSite.url).pathname;
    await v.chat(`Please test ${link}`); let code;
    for (let i = 0; i < 40 && !code; i++) { await nap(1000); code = (await v.state()).messages.find(m => m.proof)?.proof?.code; }
    await v.req(st.sampleSite.owner, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'verify=' + encodeURIComponent(code) });
    return link;
  };
  return v;
}
const one = visitorJar(), two = visitorJar();
let cookie = ''; const req = (...a) => one.req(...a).finally(() => { cookie = one.cookie; });
const state = () => one.state(), chat = t => one.chat(t);
const tests = () => JSON.parse(fs.readFileSync(path.join(DATA, 'days.json'), 'utf8'))[`tests ${new Date().toISOString().slice(0, 10)}`] || 0;
const checks = []; const check = (ok, what) => { checks.push(ok); console.log(ok ? 'PASS' : 'FAIL', what); };
(async () => {
  const link = await one.prove(), link2 = await two.prove(); cookie = one.cookie;
  const before = tests(); await chat(`Done, the code is on my site: ${link}`);
  const b = await chromium.launch({ channel: 'chromium' });
  const open = async () => { const c = await b.newContext(); await c.addCookies([{ name: 'desk_vid', value: cookie.split('=')[1], domain: 'localhost', path: '/' }]); const p = await c.newPage(); await p.goto(BASE + '/'); return p; };
  const a = await open();
  for (let i = 0; i < 240; i++) { await nap(1000); if ((await state()).messages.some(m => m.knot?.e === 'save')) break; }
  await two.chat(`Done, the code is on my site: ${link2}`); await nap(2000);
  check(/number 1 in the queue/.test((await two.state()).messages.map(m => m.text).join('\n')), 'the second visitor is waiting in the queue, number 1');
  console.log('she has saved her computer: closing the page and restarting the test copy');
  await a.close();
  execFileSync('sprite-env', ['services', 'restart', 'testshop']);
  for (let i = 0; i < 60; i++) { await nap(1000); try { if ((await fetch(BASE + '/health')).ok) break; } catch {} }
  let s;
  for (let i = 0; i < 900; i++) { await nap(1000); s = await state().catch(() => null); if (!s) continue; const t = s.messages.map(m => m.text).join('\n'); const after = t.split('restarted in the middle of your test')[1] || ''; if (/worst first|no problems I could show/.test(after) && /Her report|could not be made|Box said no/.test(after)) break; }
  const texts = s.messages.map(m => m.text), all = texts.join('\n');
  check(/restarted in the middle of your test\. It didn't use up a test, and she's starting it again/.test(all), 'the restart is said out loud, not silent');
  check(/worst first/.test(all.split('restarted in the middle of your test')[1] || ''), 'she started again and finished her list');
  const mid = tests();
  check(mid === before + 1, `one test counted, not two (${before} before, ${mid} after)`);
  const p = await open(); await nap(5000);
  const shown = await p.$$eval('#log .msg', l => l.length), last = await p.$eval('#log', e => e.innerText);
  const ns = s.messages.map(m => m.n);
  check(shown === s.messages.length && new Set(ns).size === ns.length, `the page opened again shows every message once (${shown} on the page, ${s.messages.length} kept)`);
  check(last.includes('worst first'), 'the page opened again shows her list');
  let asks = 0; p.on('request', r => { if (r.url().includes('/api/state')) asks++; });
  await nap(15000); const visible = asks; asks = 0;
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await nap(30000); const hidden = asks;
  check(visible >= 6 && hidden <= 3, `a hidden tab asks far less often (${visible} times in 15 s shown, ${hidden} times in 30 s hidden)`);
  await b.close();
  // the second visitor: told, kept their place behind the first, and their own test ran and was counted once
  let s2; for (let i = 0; i < 900; i++) { s2 = await two.state().catch(() => null); const t = (s2?.messages || []).map(m => m.text).join('\n'); if (/worst first|no problems I could show|didn't start|hit a fault/.test(t.split('restarted while you were waiting')[1] || '') && /Her report|could not be made|Box said no|didn't start|hit a fault/.test(t.split('restarted while you were waiting')[1] || '')) break; await nap(1000); }
  const t2 = s2.messages.map(m => m.text).join('\n'), after2 = t2.split('restarted while you were waiting')[1] || '';
  check(/restarted while you were waiting\. You've kept your place/.test(t2), 'the second visitor is told about the restart and keeps their place');
  const firstDone = s.messages.find(m => /worst first/.test(m.text))?.at, secondStart = s2.messages.find(m => /^Testing /.test(m.text) && m.at > (s2.messages.find(x => /kept your place/.test(x.text))?.at || ''))?.at;
  check(!!secondStart && (!firstDone || secondStart >= firstDone), "the second visitor's test started after the first one finished (place kept, not jumped)");
  check(/worst first/.test(after2), "the second visitor's test ran and finished its list");
  check(tests() === before + 2, `the second visitor's test counted once (${before + 2} expected, ${tests()} counted)`);
  console.log('RESULT restart', checks.every(Boolean) ? 'PASS' : 'FAIL');
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
