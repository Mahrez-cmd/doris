// One stage of the rewind test. Usage: node visit.js before|change|after <label>
// Prints what the browser really shows. Exits 1 if a check fails.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const [stage, label = 'x'] = process.argv.slice(2);
const DATA = process.env.DORIS_DATA || path.join(__dirname, 'data');
const SHOP = `http://127.0.0.1:${process.env.SHOP_PORT || 4173}`;
const PROFILE = path.join(DATA, 'profile'), VISIT = path.join(DATA, 'visit.json'), STATE = path.join(DATA, 'browser-state.json'), MARK = path.join(DATA, 'changed-after-save.txt');
const shots = path.join(DATA, 'shots'); fs.mkdirSync(shots, { recursive: true });
const t0 = Date.now(), took = {}; let last = t0;
const lap = n => { took[n] = Date.now() - last; last = Date.now(); };
let ok = true; const check = (what, pass, saw) => { if (!pass) ok = false; console.log(`${pass ? 'PASS' : 'FAIL'}  ${what}  (saw: ${saw})`); };
const note = (what, saw) => console.log(`NOTE  ${what}: ${saw}`);
const open = dir => chromium.launchPersistentContext(dir, { channel: 'chromium', headless: true, viewport: { width: 900, height: 600 } });
const replay = async (page, steps) => { for (const s of steps) {
  if (s.do === 'open') await page.goto(s.to); if (s.do === 'type') await page.fill(s.in, s.text);
  if (s.do === 'press') { await page.click(s.on); if (s.then) await page.waitForSelector(s.then); }
  console.log('STEP ', JSON.stringify(s)); } };
const see = async page => page.evaluate(() => { const q = i => document.getElementById(i)?.textContent ?? null;
  return { address: location.href, who: q('who'), basket: q('basket'), note: q('note'), typed: document.querySelector('#note')?.value ?? null, tabOnly: sessionStorage.getItem('tab_only'), shortCookie: /short_visit=/.test(document.cookie) }; });
const first = [{ do: 'open', to: SHOP + '/' }, { do: 'type', in: '[name=name]', text: 'Doris' }, { do: 'press', on: '#login', then: '#add' }, { do: 'press', on: '#add' }];
const lost = [{ do: 'type', in: '#note', text: 'Please wrap it' }];
const next = [{ do: 'press', on: '#go', then: '#clear' }];
(async () => {
  console.log(`== ${stage} ${label}  ${new Date().toISOString()}  machine-up ${fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]}s  boot ${fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim().slice(0, 8)}`);
  if (stage === 'before') { fs.rmSync(PROFILE, { recursive: true, force: true }); for (const f of [VISIT, STATE, MARK]) fs.rmSync(f, { force: true }); }
  if (stage === 'after') check('the file written after the save is gone, so the disk really went back', !fs.existsSync(MARK), fs.existsSync(MARK) ? 'still there' : 'gone');
  const ctx = await open(PROFILE), page = ctx.pages()[0] || await ctx.newPage(); lap('open browser');
  if (stage === 'before') {
    await replay(page, first); await replay(page, lost);
    const s = await see(page); check('logged in', s.who === 'Doris', s.who); check('one jumper in basket', s.basket === 'Green jumper', s.basket);
    note('half-typed gift note', s.typed); note('tab-only memory', s.tabOnly); note('short-lived cookie present', s.shortCookie);
    fs.writeFileSync(VISIT, JSON.stringify({ address: s.address, first, lost, next, label }, null, 1)); await ctx.storageState({ path: STATE });
  }
  if (stage === 'change') {
    await page.goto(SHOP + '/basket'); await page.click('#clear'); let s = await see(page); check('basket emptied', s.basket === 'empty', s.basket);
    await page.click('#logout'); await page.waitForSelector('#login'); s = await see(page); check('logged out', s.who === 'not logged in', s.who);
    fs.writeFileSync(MARK, label + '\n');
  }
  if (stage === 'after') {
    const v = JSON.parse(fs.readFileSync(VISIT)); check('recorded visit is the one from this run', v.label === label, v.label);
    await page.goto(v.address); let s = await see(page); lap('reopen page');
    check('still logged in', s.who === 'Doris', s.who); check('basket is back', s.basket === 'Green jumper', s.basket);
    note('half-typed gift note', s.typed || 'lost'); note('tab-only memory', s.tabOnly || 'lost'); note('short-lived cookie', s.shortCookie ? 'kept' : 'lost');
    const gone = JSON.parse(fs.readFileSync(STATE)).cookies.filter(c => c.expires === -1); await ctx.addCookies(gone); await page.reload();
    note('short-lived cookie after loading the saved copy', (await see(page)).shortCookie ? 'back' : 'still lost');
    await page.screenshot({ path: path.join(shots, `${label}-after-rewind.png`) });
    if (s.who === 'Doris') { await replay(page, [...v.lost, ...v.next]); s = await see(page);
      check('lost steps replayed and she got to the basket page', s.address.includes('/basket') && s.note === 'Please wrap it' && s.basket === 'Green jumper', `${s.address} / ${s.note} / ${s.basket}`); }
    lap('replay'); await page.screenshot({ path: path.join(shots, `${label}-after-replay.png`) });
    const dir = path.join(DATA, 'fresh-profile'); fs.rmSync(dir, { recursive: true, force: true });
    const c2 = await open(dir), p2 = c2.pages()[0] || await c2.newPage(); await replay(p2, [...v.first, ...v.lost, ...v.next]); s = await see(p2);
    check('whole recording also replays from nothing in a clean browser', s.who === 'Doris' && s.basket === 'Green jumper' && s.note === 'Please wrap it', `${s.who} / ${s.basket} / ${s.note}`); await c2.close(); lap('full replay');
  }
  if (stage !== 'after') { await page.screenshot({ path: path.join(shots, `${label}-${stage}.png`) }); lap('visit'); }
  await ctx.close(); lap('close browser');
  console.log('TIMES ', JSON.stringify(took), 'total', Date.now() - t0, 'ms'); console.log(ok ? `RESULT ${stage} ${label} PASS` : `RESULT ${stage} ${label} FAIL`); process.exit(ok ? 0 : 1);
})().catch(e => { console.log('ERROR', e.stack); console.log(`RESULT ${stage} ${label} FAIL`); process.exit(1); });
