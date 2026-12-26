// Records the film run: a developer who has just built a site (our sample booking site, Snip & Style) tests it
// with Doris, on the test copy's page, like a visitor: paste the link, get the code, put the code on the site
// (its settings page), paste the link again, the test, her list, a few fixes, "check again", the recheck.
// Saves, from that one run: chat pictures (JPEG), the settings page, the before/after picture of each try, each
// page she looked at, the phone views, both reports (PDF and a JPEG of each), her voice lines, and the log.
// Usage (on the front desk): node desk/record-dev.js OUTDIR [deskPort] [publicBase]
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const OUT = process.argv[2], PORT = process.argv[3] || 8098, PUBLIC = process.argv[4] || 'https://doris-front-desk-calqa.sprites.app';
const DATA = process.env.DORIS_DATA || '/home/sprite/doris/data-test';
fs.mkdirSync(OUT, { recursive: true });
const nap = ms => new Promise(ok => setTimeout(ok, ms));
const FIXES = ['long', 'empty', 'email', 'prices'];   // the four worst, mended before the recheck; the rest stay broken
(async () => {
  const t0 = Date.now(), log = [];
  const note = (what, extra = {}) => { const e = { at: new Date().toISOString(), s: Math.round((Date.now() - t0) / 100) / 10, what, ...extra }; log.push(e); console.log(e.s + 's', what); };
  const b = await chromium.launch({ channel: 'chromium' });
  const p = await b.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('#say');
  const st0 = await p.evaluate(() => fetch('/api/state').then(r => r.json()));
  const siteUrl = PUBLIC + new URL(st0.sampleSite.url).pathname;   // the site's public address, as a developer would paste it
  let n = 0, seen = 0; const shots = [];
  const utc = () => new Date().toISOString();
  const snap = async (part, scroll = 'last') => { await p.evaluate(sc => { const l = document.getElementById('log'); if (sc === 'form') document.getElementById('say').scrollIntoView({ block: 'center' }); else l.lastElementChild?.scrollIntoView({ block: 'end' }); }, scroll); await nap(300); const f = `chat-${String(++n).padStart(2, '0')}.jpg`; await p.screenshot({ path: path.join(OUT, f), type: 'jpeg', quality: 90 }); shots.push({ file: f, part, at: utc() }); };
  // a long message: shots from its top, one screen at a time, so the whole of it is seen
  const whole = async (re, part) => { const tops = await p.evaluate(src => { const r = new RegExp(src); const m = [...document.querySelectorAll('#log .msg')].reverse().find(e => r.test(e.innerText)); if (!m) return []; const y = m.getBoundingClientRect().top + scrollY - 20, h = m.offsetHeight + 40, out = []; for (let t = y; t < y + h; t += 900) out.push(t); return out; }, re.source); for (const [i, t] of tops.entries()) { await p.evaluate(t => scrollTo(0, t), t); await nap(300); const f = `chat-${String(++n).padStart(2, '0')}.jpg`; await p.screenshot({ path: path.join(OUT, f), type: 'jpeg', quality: 90 }); shots.push({ file: f, part: `${part}${tops.length > 1 ? ` (${i + 1} of ${tops.length})` : ''}`, at: utc() }); } };
  const text = () => p.$eval('#log', e => e.innerText);
  async function watch(part, done, ms = 600000) { const s = Date.now(); while (Date.now() - s < ms) { const c = await p.$$eval('#log .msg', l => l.length); if (c > seen) { seen = c; await snap(part); } if (done(await text())) break; await nap(1200); } await nap(1200); await snap(part + '-end'); }
  const send = async t => { await p.fill('#text', t); await p.click('#say button[type=submit]'); note('typed: ' + t); };
  // the site's home page before anything, and its source before the code goes in
  const h = await b.newPage({ viewport: { width: 1280, height: 660 } }); await h.goto(siteUrl, { waitUntil: 'networkidle' });
  await h.screenshot({ path: path.join(OUT, 'home-before.jpg'), type: 'jpeg', quality: 90 });
  fs.writeFileSync(path.join(OUT, 'home-source-before.txt'), await (await fetch(siteUrl)).text()); note('home page and source before');
  await snap('start'); note('page open');
  // 1. paste the link: she asks for proof and gives a code
  const first = `Hi Doris, I've just built my booking site. Please test it: ${siteUrl}`;
  await p.fill('#text', first); await snap('link typed in', 'form'); await p.click('#say button[type=submit]'); note('typed: ' + first);
  await nap(800); await snap('link sent');
  await watch('code', t => /doris-verify/.test(t), 60000); await whole(/doris-verify/, 'her code');
  const st1 = await p.evaluate(() => fetch('/api/state').then(r => r.json()));
  const code = st1.messages.filter(m => m.proof).at(-1)?.proof?.code; if (!code) throw new Error('no code was given');
  note('she gave a code');
  // 2. put the code on the site, in its settings page
  const o = await b.newPage({ viewport: { width: 800, height: 900 }, deviceScaleFactor: 2 });
  await o.context().addCookies(await p.context().cookies());
  await o.goto(`http://localhost:${PORT}${st1.sampleSite.owner}`); await o.fill('#verify', code);
  await o.screenshot({ path: path.join(OUT, 'settings-code.jpg'), type: 'jpeg', quality: 90 });
  await o.click('form button'); await o.waitForLoadState(); note('code saved on the site');
  fs.writeFileSync(path.join(OUT, 'home-source-after.txt'), await (await fetch(siteUrl)).text());
  // 3. paste the link again: proven, the test runs
  await send(`Done, the code is on my site: ${siteUrl}`);
  await watch('test', t => /report \(PDF, with pictures\) is saved|could not be made|Box said no|didn't start/.test(t.split('the code is on my site').pop()));
  note('first test finished'); await whole(/worst first/, 'her whole list');
  // 4. a few fixes in the site's settings, then "check again"
  for (const f of FIXES) { await o.goto(`http://localhost:${PORT}${st1.sampleSite.owner}`); await o.locator(`form:has(input[name=fix][value=${f}]) button`).click(); await o.waitForLoadState(); }
  await o.screenshot({ path: path.join(OUT, 'settings-fixed.jpg'), type: 'jpeg', quality: 90 }); note('fixed: ' + FIXES.join(', '));
  const reports = async () => (await text()).split('report (PDF, with pictures) is saved').length;
  const before2 = await reports();
  await p.fill('#text', "I've fixed it, check again please!"); await snap('fixed, check again typed', 'form'); await p.click('#say button[type=submit]'); note("typed: I've fixed it, check again please!");
  await watch('recheck', t => t.split('report (PDF, with pictures) is saved').length > before2 || /could not be made|Box said no|didn't start|all the site tests/.test(t.split('check again please!').slice(1).join('')));
  note('recheck finished'); await whole(/I checked again/, 'her whole answer');
  const st = await p.evaluate(() => fetch('/api/state').then(r => r.json()));
  // her voice lines (only lines the server marked as hers to speak)
  const voice = [];
  for (const m of st.messages.filter(m => m.from === 'doris' && m.speak)) {
    const r = await p.evaluate(async n => { const x = await fetch(`/api/voice/${n}.mp3`); return x.ok ? Array.from(new Uint8Array(await x.arrayBuffer())) : x.status; }, m.n);
    if (Array.isArray(r)) { const f = `voice-${String(voice.length + 1).padStart(2, '0')}.mp3`; fs.writeFileSync(path.join(OUT, f), Buffer.from(r)); voice.push({ file: f, n: m.n, at: m.at, text: m.text }); } else voice.push({ n: m.n, at: m.at, text: m.text, error: r });
  }
  // the two tests' records, pictures and reports
  const ids = fs.readdirSync(path.join(DATA, 'tests')).filter(f => f.endsWith('.json')).sort().slice(-2).map(f => f.replace('.json', ''));
  const tests = [];
  for (const [i, id] of ids.entries()) {
    const name = i === 0 ? 'test' : 'recheck', rec = JSON.parse(fs.readFileSync(path.join(DATA, 'tests', id + '.json'), 'utf8')); tests.push(rec);
    const pd = path.join(DATA, 'tests', id); fs.mkdirSync(path.join(OUT, name), { recursive: true });
    if (fs.existsSync(pd)) for (const f of fs.readdirSync(pd)) fs.copyFileSync(path.join(pd, f), path.join(OUT, name, f));
    fs.copyFileSync(path.join(DATA, 'reports', `test-${id}.pdf`), path.join(OUT, `${name}-report.pdf`));
    const q = await b.newPage({ viewport: { width: 800, height: 1100 }, deviceScaleFactor: 2 }); await q.setContent(fs.readFileSync(path.join(DATA, 'reports', `test-${id}.html`), 'utf8'), { waitUntil: 'load' });
    await q.screenshot({ path: path.join(OUT, `${name}-report.jpg`), type: 'jpeg', quality: 90, fullPage: true }); await q.close();
  }
  const tlen = x => ({ id: x.id, kind: x.kind, at: x.result.at, test_s: Math.round(x.result.ms / 100) / 10, rewinds_s: (x.result.form?.rewinds || []).map(r => Math.round(r.ms / 100) / 10), problems: x.result.problems.length, memory: x.memory || null });
  fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify({ site: siteUrl, code, fixes: FIXES, started: new Date(t0).toISOString(), ended: utc(), took_s: Math.round((Date.now() - t0) / 1000), steps: log, shots, voice, tests: tests.map(tlen), times: 'all times are UTC (ISO 8601)' }, null, 1));
  fs.writeFileSync(path.join(OUT, 'chat.json'), JSON.stringify(st.messages.map(m => ({ n: m.n, at: m.at, from: m.from, text: m.text, knot: m.knot, speak: !!m.speak })), null, 1));
  fs.writeFileSync(path.join(OUT, 'tests.json'), JSON.stringify(tests, null, 1));
  await b.close(); console.log('RECORDED', n, 'chat pictures,', voice.filter(v => v.file).length, 'voice lines ->', OUT);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
