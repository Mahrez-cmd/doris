// Records one full real site test for the film, through the live page, like a visitor: press "Test the jumper
// shop for me", watch the knot, the tries and the rewinds, get the report; fix the phone field in the
// shopkeeper's panel, say "I've fixed it, check again", get the recheck. Chat pictures at device scale 2.
// Usage (on the front desk): node desk/record-test.js OUTDIR
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const DATA = '/home/sprite/doris/data';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
(async () => {
  const b = await chromium.launch({ channel: 'chromium' }); const p = await b.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto('http://localhost:8080/'); await p.waitForSelector('#behind'); await p.click('#behind > summary');
  let n = 0, seen = 0; const shots = [];
  const snap = async (part) => { await p.evaluate(() => { const l = document.getElementById('log'); l.lastElementChild?.scrollIntoView({ block: 'end' }); }); await nap(400); const f = `chat-${String(++n).padStart(2, '0')}.png`; await p.screenshot({ path: path.join(OUT, f) }); shots.push({ file: f, part, at: new Date().toISOString() }); };
  const count = () => p.$$eval('#log .msg', l => l.length);
  async function watch(part, done, ms = 600000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const c = await count(); if (c > seen) { seen = c; await snap(part); } if (done(await p.$eval('#log', e => e.innerText))) break; await nap(1500); }
    await nap(1500); await snap(part + '-end');
  }
  await snap('start');
  await p.click('#testdemo'); await p.click('#talk');   // the conversation shows every knot and try
  await watch('test', t => /report \(PDF, with pictures\) is saved|could not be made|Box said no/.test(t));
  // the shopkeeper fixes the phone field (the page's own switch), then asks her to check again
  await p.evaluate(() => fetch('/api/keeper', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fix: 'phone', on: true }) }));
  await p.fill('#question', "I've fixed the phone box. Check again please!"); await p.click('#ask button[type=submit]');
  const before = (await p.$eval('#log', e => e.innerText)).split('report (PDF').length;
  await watch('recheck', t => t.split('report (PDF').length > before || /could not be made|Box said no/.test(t.split('checked again').pop() || ''));
  const st = await p.evaluate(() => fetch('/api/state').then(r => r.json()));
  fs.writeFileSync(path.join(OUT, 'chat.json'), JSON.stringify({ messages: st.messages.map(m => ({ n: m.n, at: m.at, from: m.from, text: m.text, knot: m.knot })), shots }, null, 1));
  // the two reports, as made for Box
  const reps = fs.readdirSync(path.join(DATA, 'reports')).filter(f => /^test-.*\.html$/.test(f)).sort().slice(-2);
  for (const [i, f] of reps.entries()) {
    const name = i === 0 ? 'report' : 'recheck-report';
    fs.copyFileSync(path.join(DATA, 'reports', f.replace('.html', '.pdf')), path.join(OUT, name + '.pdf'));
    const q = await b.newPage({ viewport: { width: 800, height: 1100 }, deviceScaleFactor: 2 }); await q.setContent(fs.readFileSync(path.join(DATA, 'reports', f), 'utf8'), { waitUntil: 'load' });
    await q.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true }); await q.close();
  }
  const tests = fs.readdirSync(path.join(DATA, 'tests')).sort().slice(-2).map(f => JSON.parse(fs.readFileSync(path.join(DATA, 'tests', f), 'utf8')));
  fs.writeFileSync(path.join(OUT, 'tests.json'), JSON.stringify(tests, null, 1));
  await b.close(); console.log('recorded', n, 'chat pictures, reports', reps.length, '->', OUT);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
