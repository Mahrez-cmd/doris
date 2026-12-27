// Records the film run on the page: a developer who has just built a site (our sample booking site, Snip & Style)
// tests it with Doris, on the test copy, like a visitor: paste the link, get the code, put the code on the site (its
// settings page), the test, her list, a few fixes, "Check again", the second check, and handing the site over. Then a
// morning visit, sent by hand on our own sample site, up to her letter.
// Saves, from that one run: every screen twice (page-NN-NAME.jpg at 800 by 1000, page-NN-NAME-wide.jpg at 1280 by 720),
// each bug opened, the whole of each long screen, the site's settings page, the before/after picture of each try, each
// page she looked at, the phone views, both reports (PDF and a JPEG of each), her voice lines, and the log.
// Usage (on the front desk): node desk/record-dev.js OUTDIR [deskPort] [publicBase]
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const OUT = process.argv[2], PORT = process.argv[3] || 8098, PUBLIC = process.argv[4] || 'https://doris-front-desk-calqa.sprites.app';
const DATA = process.env.DORIS_DATA || '/home/sprite/doris/data-test';
fs.mkdirSync(OUT, { recursive: true });
const nap = ms => new Promise(ok => setTimeout(ok, ms)), utc = () => new Date().toISOString();
const FIXES = ['long', 'empty', 'email', 'prices'];   // the four worst, mended before the second check; the rest stay broken
const TALL = { width: 800, height: 1000 }, WIDE = { width: 1280, height: 720 };
(async () => {
  const t0 = Date.now(), log = [], shots = []; let n = 0;
  const note = (what, extra = {}) => { const e = { at: utc(), s: Math.round((Date.now() - t0) / 100) / 10, what, ...extra }; log.push(e); console.log(e.s + 's', what); };
  const b = await chromium.launch({ channel: 'chromium' });
  const p = await b.newPage({ viewport: TALL, deviceScaleFactor: 2 });
  // the site here is our sample one, but the film is about a developer's own: so the page isn't told that it can put the code on by itself
  await p.route('**/api/state*', async r => { const a = await r.fetch(), j = await a.json(); await r.fulfill({ response: a, json: { ...j, sampleSite: null } }); });
  await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('#text');
  const st = () => p.request.get(`http://localhost:${PORT}/api/state`).then(r => r.json()), st0 = await st();
  const siteUrl = PUBLIC + new URL(st0.sampleSite.url).pathname;   // the site's public address, as a developer would paste it
  const at = () => p.evaluate(() => document.documentElement.dataset.at), till = (s, ms = 600000) => p.waitForFunction(x => document.documentElement.dataset.at === x, s, { timeout: ms });
  const one = async (name, part, o = {}) => { const file = `page-${String(n).padStart(2, '0')}-${name}.jpg`; await p.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 90, ...o }); shots.push({ file, part, screen: await at(), at: utc() }); };
  // one moment, tall and wide; whole: the full length of the screen too
  async function snap(name, { whole = false, quick = false } = {}) {
    n++; await nap(quick ? 60 : 400); await one(name, name); if (whole) await one(name + '-whole', name + ', all of it', { fullPage: true });
    if (!quick) { await p.setViewportSize(WIDE); await nap(300); await one(name + '-wide', name + ', wide'); if (whole) await one(name + '-wide-whole', name + ', wide, all of it', { fullPage: true }); await p.setViewportSize(TALL); await nap(150); }
  }
  // while she works: a picture each time what she is doing changes, and one halfway through each try
  async function watch(name, next) { let was = '', since = 0, half = false; for (const s = Date.now(); Date.now() - s < 600000;) { if ((await at()) === next) return; const now = await p.evaluate(() => (document.getElementById('now')?.textContent || '') + (document.getElementById('try')?.textContent || '')); if (now !== was) { was = now; since = Date.now(); half = false; await snap(name, { quick: true }); } else if (!half && Date.now() - since > 5000) { half = true; await snap(name, { quick: true }); } await nap(400); } throw new Error('gave up waiting for ' + next); }

  // the site's home page before anything, and its source before the code goes in
  const h = await b.newPage({ viewport: { width: 1280, height: 660 } }); await h.goto(siteUrl, { waitUntil: 'networkidle' });
  await h.screenshot({ path: path.join(OUT, 'home-before.jpg'), type: 'jpeg', quality: 90 });
  fs.writeFileSync(path.join(OUT, 'home-source-before.txt'), await (await fetch(siteUrl)).text()); note('home page and source before');
  await snap('start', { whole: true }); note('page open');
  // 1. paste the link: she asks for proof and gives a code
  await p.fill('#text', siteUrl); await snap('link-pasted'); await p.click('#say button[type=submit]'); note('pasted: ' + siteUrl);
  await till('code', 60000); await snap('code'); const code = (await st()).messages.filter(m => m.proof).at(-1)?.proof?.code; if (!code) throw new Error('no code was given'); note('she gave a code');
  // 2. put the code on the site, in its settings page
  const o = await b.newPage({ viewport: { width: 800, height: 900 }, deviceScaleFactor: 2 }), owner = `http://localhost:${PORT}${st0.sampleSite.owner}`;
  await o.context().addCookies(await p.context().cookies()); await o.goto(owner); await o.fill('#verify', code);
  await o.screenshot({ path: path.join(OUT, 'settings-code.jpg'), type: 'jpeg', quality: 90 });
  await o.click('form button'); await o.waitForLoadState(); note('code saved on the site');
  fs.writeFileSync(path.join(OUT, 'home-source-after.txt'), await (await fetch(siteUrl)).text());
  await p.unroute('**/api/state*');   // from here on the page may say whose site it is
  // 3. "It's there. Start testing": proven, the test runs
  await p.click('[data-do=there]'); await till('testing', 60000); note('the test started'); await watch('testing', 'list'); note('her list is out');
  await p.waitForSelector('.bug'); await p.waitForFunction(() => [...document.querySelectorAll('#app .pic img')].filter(i => i.offsetParent).every(i => i.complete)); await snap('list', { whole: true });
  const bugs = await p.locator('#app .bug').count(); for (let i = 1; i < bugs; i++) { await p.click(`#app .bug[data-n="${i}"]`); await p.locator(`#list-${i}`).scrollIntoViewIfNeeded(); await snap(`bug-${i + 1}`); }
  await p.waitForSelector('.tools a', { state: 'attached', timeout: 180000 }); note('the report is ready');
  // 4. a few fixes in the site's settings, then "Check again"
  for (const f of FIXES) { await o.goto(owner); await o.locator(`form:has(input[name=fix][value=${f}]) button`).click(); await o.waitForLoadState(); }
  await o.screenshot({ path: path.join(OUT, 'settings-fixed.jpg'), type: 'jpeg', quality: 90 }); note('fixed: ' + FIXES.join(', '));
  await p.waitForFunction(() => fetch('/api/state').then(r => r.json()).then(s => !s.busy), null, { timeout: 180000, polling: 2000 });
  await p.evaluate(() => scrollTo(0, 0)); await p.click('[data-do=recheck]'); await till('checking', 60000); note('pressed Check again'); await watch('checking', 'after'); await p.waitForSelector('.patches'); await nap(800); await snap('after', { whole: true }); note('the second check is out');
  // the conversation, whole: her words, the knots and her memory
  await p.click('#talk'); await nap(400); await snap('chat'); await p.click('#asker .x');
  // 5. hand the site over, then a morning visit by hand on our own sample site, up to her letter
  await p.locator('[data-do=take]').scrollIntoViewIfNeeded(); await snap('offer'); await p.click('[data-do=take]'); await till('mornings', 60000); await snap('looks-after-it', { whole: true }); note('handed over');
  await p.evaluate(() => { location.hash = '#watch'; }); await till('watch', 20000); await snap('morning-visit'); await p.waitForFunction(() => fetch('/api/state').then(r => r.json()).then(s => !s.busy), null, { timeout: 180000, polling: 2000 });
  await p.click('#house .btn'); note('sent her round'); await p.waitForSelector('#log-steps', { timeout: 60000 }); { let steps = -1; for (const s = Date.now(); Date.now() - s < 300000;) { const k = await p.locator('#log-steps li').count(); if (!(await p.locator('#log-steps').count())) break; if (k !== steps) { steps = k; await snap('going-round', { quick: true }); } await nap(400); } }
  await nap(1200); await snap('letter', { whole: true }); note('the visit is over: ' + (await p.innerText('#app h1')));

  const end = await st();
  // her voice lines (only lines the server marked as hers to speak)
  const voice = [];
  for (const m of end.messages.filter(m => m.from === 'doris' && m.speak)) { const r = await p.request.get(`http://localhost:${PORT}/api/voice/${m.n}.mp3`); if (r.ok()) { const f = `voice-${String(voice.length + 1).padStart(2, '0')}.mp3`; fs.writeFileSync(path.join(OUT, f), await r.body()); voice.push({ file: f, n: m.n, at: m.at, text: m.text }); } else voice.push({ n: m.n, at: m.at, text: m.text, error: r.status() }); }
  // the two tests' records, pictures and reports
  const ids = fs.readdirSync(path.join(DATA, 'tests')).filter(f => f.endsWith('.json')).sort().slice(-2).map(f => f.replace('.json', '')), tests = [];
  for (const [i, id] of ids.entries()) {
    const name = i === 0 ? 'test' : 'recheck', rec = JSON.parse(fs.readFileSync(path.join(DATA, 'tests', id + '.json'), 'utf8')), pd = path.join(DATA, 'tests', id); tests.push(rec); fs.mkdirSync(path.join(OUT, name), { recursive: true });
    if (fs.existsSync(pd)) for (const f of fs.readdirSync(pd)) fs.copyFileSync(path.join(pd, f), path.join(OUT, name, f));
    fs.copyFileSync(path.join(DATA, 'reports', `test-${id}.pdf`), path.join(OUT, `${name}-report.pdf`));
    const q = await b.newPage({ viewport: { width: 800, height: 1100 }, deviceScaleFactor: 2 }); await q.setContent(fs.readFileSync(path.join(DATA, 'reports', `test-${id}.html`), 'utf8'), { waitUntil: 'load' });
    await q.screenshot({ path: path.join(OUT, `${name}-report.jpg`), type: 'jpeg', quality: 90, fullPage: true }); await q.close();
  }
  const tlen = x => ({ id: x.id, kind: x.kind, at: x.result.at, test_s: Math.round(x.result.ms / 100) / 10, rewinds_s: (x.result.form?.rewinds || []).map(r => Math.round(r.ms / 100) / 10), problems: x.result.problems.length, memory: x.memory || null });
  fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify({ site: siteUrl, code, fixes: FIXES, started: new Date(t0).toISOString(), ended: utc(), took_s: Math.round((Date.now() - t0) / 1000), steps: log, shots, voice, tests: tests.map(tlen), morning: end.house?.demo || null, times: 'all times are UTC (ISO 8601)' }, null, 1));
  fs.writeFileSync(path.join(OUT, 'chat.json'), JSON.stringify(end.messages.map(m => ({ n: m.n, at: m.at, from: m.from, text: m.text, knot: m.knot, speak: !!m.speak })), null, 1));
  fs.writeFileSync(path.join(OUT, 'tests.json'), JSON.stringify(tests, null, 1));
  await b.close(); console.log('RECORDED', shots.length, 'pictures of the page,', voice.filter(v => v.file).length, 'voice lines ->', OUT);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
