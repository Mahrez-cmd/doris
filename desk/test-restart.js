// A restart in the middle of a site test, and a page closed and opened again, on the test copy with her real computer.
// Checks: she says the restart happened (never silent), starts the test again and finishes it, only one test is
// counted, the page opened again shows every message once, and a hidden tab asks the server far less often.
// Usage (on the front desk): node desk/test-restart.js PORT DATADIR
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const [PORT, DATA] = [process.argv[2] || 8098, process.argv[3]];
const BASE = `http://localhost:${PORT}`, PUBLIC = process.env.PUBLIC_BASE || 'https://doris-front-desk-calqa.sprites.app';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
let cookie = '';
const req = async (p, opts = {}) => { const r = await fetch(BASE + p, { ...opts, redirect: 'manual', headers: { ...(opts.headers || {}), cookie } }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r; };
const state = async () => (await req('/api/state')).json();
const chat = text => req('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
const tests = () => JSON.parse(fs.readFileSync(path.join(DATA, 'days.json'), 'utf8'))[`tests ${new Date().toISOString().slice(0, 10)}`] || 0;
const checks = []; const check = (ok, what) => { checks.push(ok); console.log(ok ? 'PASS' : 'FAIL', what); };
(async () => {
  const st = await state(), link = PUBLIC + new URL(st.sampleSite.url).pathname;
  await chat(`Please test ${link}`); let code;
  for (let i = 0; i < 40 && !code; i++) { await nap(1000); code = (await state()).messages.find(m => m.proof)?.proof?.code; }
  await req(st.sampleSite.owner, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'verify=' + encodeURIComponent(code) });
  const before = tests(); await chat(`Done, the code is on my site: ${link}`);
  const b = await chromium.launch({ channel: 'chromium' });
  const open = async () => { const c = await b.newContext(); await c.addCookies([{ name: 'desk_vid', value: cookie.split('=')[1], domain: 'localhost', path: '/' }]); const p = await c.newPage(); await p.goto(BASE + '/'); return p; };
  const a = await open();
  for (let i = 0; i < 240; i++) { await nap(1000); if ((await state()).messages.some(m => m.knot?.e === 'save')) break; }
  console.log('she has saved her computer: closing the page and restarting the test copy');
  await a.close();
  execFileSync('sprite-env', ['services', 'restart', 'testshop']);
  for (let i = 0; i < 60; i++) { await nap(1000); try { if ((await fetch(BASE + '/health')).ok) break; } catch {} }
  let s;
  for (let i = 0; i < 900; i++) { await nap(1000); s = await state().catch(() => null); if (!s) continue; const t = s.messages.map(m => m.text).join('\n'); const after = t.split('restarted in the middle of your test')[1] || ''; if (/worst first|no problems I could show/.test(after) && /Her report|could not be made|Box said no/.test(after)) break; }
  const texts = s.messages.map(m => m.text), all = texts.join('\n');
  check(/restarted in the middle of your test\. It didn't use up a test, and she's starting it again/.test(all), 'the restart is said out loud, not silent');
  check(/worst first/.test(all.split('restarted in the middle of your test')[1] || ''), 'she started again and finished her list');
  check(tests() === before + 1, `one test counted, not two (${before} before, ${tests()} after)`);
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
  console.log('RESULT restart', checks.every(Boolean) ? 'PASS' : 'FAIL');
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
