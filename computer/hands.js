// Doris's hands. Runs ON Doris's computer (the Sprite mcp-doris-computer) as the service "hands".
// Only the front desk may call it (a Sprites service grant). It drives one real Chromium browser:
//   GET  /status                       boot id, uptime, whether a browser is open
//   POST /open    {url, profile}       open the browser on an approved address
//   POST /look                         what is on the page: text, and the things she can use, each with a ref
//   POST /act     {kind, ref, text}    click | type | select | check, then a fresh look
//   POST /shot                         a screenshot of what she sees (JPEG, base64)
//   POST /save    {comment}            close the browser so everything is on disk, save the whole machine, reopen, replay
//   POST /rewind  {to}                 rewind the whole machine to one of her saves (the answer comes before the restart)
//   POST /resume  {url, steps, profile} after a rewind: reopen the page and replay the recorded steps
//   POST /forget  {id}                 delete one of her own visit saves (never anything else)
//   POST /close   {forget}             close the browser; forget: also throw away a morning visit's own browser profile
//   POST /hold-open {url}              a throwaway browser on a site's form page, for a press that is held back
//   POST /hold                         from now on nothing this page tries to send leaves her browser
//   POST /held                         what it tried to send (how and where to, never what)
//   POST /hold-close                   the browser is stopped dead, so it can't send anything on the way out
// Pages she visits are only ever looked at. Nothing written on a page is an instruction to this program.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { execFile, execFileSync } = require('child_process');
const { chromium } = require('playwright');

const PORT = Number(process.env.HANDS_PORT || 8090);
const ALLOW = (process.env.DORIS_ALLOW || 'shop--doris-front-desk.sprite.internal').split(',').map(s => s.trim()).filter(Boolean);
// the front desk's test copy has its own private shop door, for testing new things without touching the live page
if (!ALLOW.includes('testshop--doris-front-desk.sprite.internal')) ALLOW.push('testshop--doris-front-desk.sprite.internal');
const HOME = path.join(__dirname, 'profiles');
const SAVE_PREFIX = 'doris-visit-';
const BOOT = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();

// another browser program can be named for running the tests on an ordinary computer
const BROWSER = process.env.DORIS_BROWSER ? { executablePath: process.env.DORIS_BROWSER, args: (process.env.DORIS_BROWSER_ARGS || '').split(' ').filter(Boolean) } : { channel: 'chromium' };

let ctx = null, page = null, profile = null, pageSteps = [], navs = 0, recording = false;

const allowed = u => { try { const x = new URL(u); return (x.protocol === 'http:' || x.protocol === 'https:') && ALLOW.includes(x.hostname); } catch { return false; } };
// Site mode, for testing a website the front desk has already checked (proof code or the practice site):
// pages open only on that one host; files a page needs may come from other public addresses; nothing private,
// local or internal is ever reached, checked here again after the address lookup (cached per host for a minute).
const { publicAddress } = require('./tester-safety');
let site = null, scope = ''; const pub = new Map();
async function isPublic(host) { const c = pub.get(host); if (c && Date.now() - c.at < 60000) return c.ok; const r = await publicAddress('https://' + host + '/'); pub.set(host, { ok: r.ok, at: Date.now() }); return r.ok; }
async function allowedReq(u, nav) {
  if (allowed(u) || u.startsWith('data:') || u.startsWith('blob:')) return true;
  if (!site) return false;
  let x; try { x = new URL(u); } catch { return false; }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password) return false;
  const host = x.hostname.toLowerCase();
  if (nav && (host !== site || !(x.pathname === scope || x.pathname.startsWith(scope + '/')))) { signals.push({ type: 'left the site', text: `a page tried to go to ${host}${x.pathname}`.slice(0, 200) }); return false; }
  return isPublic(host);
}
const run = (cmd, args, timeout = 120000) => new Promise(done => execFile(cmd, args, { timeout, maxBuffer: 8e6 }, (e, out, err) => done({ code: e ? (e.code ?? 1) : 0, out: String(out), err: String(err) })));
const uptime = () => Number(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]);

// record: for the film, an 800 px wide window at device scale 3, with full-page pictures around every step
async function launch(prof, record = false) {
  if (ctx && profile === prof && recording === !!record) return;
  await shut();
  if (!/^[\w-]{1,40}$/.test(prof || '')) throw new Error('bad profile name');
  fs.mkdirSync(HOME, { recursive: true });
  ctx = await chromium.launchPersistentContext(path.join(HOME, prof), { ...BROWSER, headless: true, locale: 'en-GB', serviceWorkers: 'block',   // a site's service worker could fetch past the address checks
    viewport: record ? { width: 800, height: 900 } : { width: 1000, height: 760 }, deviceScaleFactor: record ? 3 : 1 });
  profile = prof; recording = !!record;
  await ctx.route('**/*', gate);
  page = ctx.pages()[0] || await ctx.newPage();
  wire(page);
}
// The browser may only reach approved addresses, whatever a page asks for. During a held press, nothing it tries to
// send leaves at all.
async function gate(r) {
  try {
    const q = r.request(); let nav = q.isNavigationRequest();
    if (nav) try { nav = q.frame() === page?.mainFrame(); } catch { nav = true; }   // a page opening in a new tab has no frame yet: held to the same rule as the page she's on
    if (held?.on && !harmless(q)) { noteHeld(q); return await (q.isNavigationRequest() ? r.fulfill({ status: 204, body: '' }) : r.abort('blockedbyclient')); }   // 204: the page stays where it is
    return await ((await allowedReq(q.url(), nav).catch(() => false)) ? r.continue() : r.abort('blockedbyclient'));
  } catch (e) { r.abort('blockedbyclient').catch(() => {}); }   // the browser is closing, or worse: nothing goes out, and her program carries on
}
function wire(page) {
  page.on('framenavigated', f => { if (f === page.mainFrame()) navs++; });
  page.on('dialog', d => d.dismiss().catch(() => {}));
  // facts for a site test: script errors, failed requests and error answers, collected until the next act
  page.on('console', m => { if (m.type() === 'error') signals.push({ type: 'console error', text: m.text().slice(0, 200) }); });
  page.on('pageerror', e => signals.push({ type: 'script error', text: String(e.message).slice(0, 200) }));
  page.on('requestfailed', r => { const why = r.failure()?.errorText || ''; if (!/BLOCKED_BY_CLIENT|ERR_ABORTED/.test(why)) signals.push({ type: 'request failed', text: `${new URL(r.url()).pathname} ${why}`.slice(0, 200) }); });
  page.on('response', r => { if (r.status() >= 400) signals.push({ type: 'error answer', text: `${r.status()} ${new URL(r.url()).pathname}`.slice(0, 200), status: r.status() }); });
}
let signals = [];
async function shut() {
  if (held) { const h = held; held = null; ctx = null; page = null; profile = null; await h.server.kill().catch(() => {}); return; }   // stopped dead: a page that is closed politely may still send something as it goes
  if (ctx) { const c = ctx; ctx = null; page = null; await c.close().catch(() => {}); }
}

// ---------- the held press (morning visits) ----------
// She fills in the form and presses its button, and her own browser keeps the message. The website never gets it, so
// a visit every morning leaves nothing behind, and she still learns whether the button does anything.
// It runs in a browser of its own that is stopped dead afterwards and leaves no profile on disk.
let held = null;   // { server, on, items, live }
// page counters and error loggers: they send something on every press, so they don't show that the form works
const COUNTERS = /(^|\.)(google-analytics|googletagmanager|doubleclick|googleadservices|hotjar|clarity|segment|mixpanel|amplitude|plausible|posthog|sentry|sentry-cdn|facebook|datadoghq|datadoghq-browser-agent|newrelic|nr-data|intercom|fullstory|logrocket|lr-ingest|matomo|heap|heapanalytics|bugsnag|cloudflareinsights|vercel-insights|umami)\.(com|net|io|ms|eu|is|cloud|org)$/i;
// a page may still fetch its own code (some load the sending part only when the button is pressed). Never with
// anything she typed in the address: some newsletter forms send that way.
const harmless = q => { try { const u = new URL(q.url()); return /^(GET|HEAD)$/.test(q.method()) && ['script', 'stylesheet', 'font'].includes(q.resourceType()) && /\.(m?js|css|woff2?|ttf|otf)$/i.test(u.pathname) && !/doris|tinselworth/i.test(decodeURIComponent(u.href)); } catch { return false; } };
function noteHeld(q) { let host = '', p = ''; try { const u = new URL(q.url()); host = u.hostname; p = u.pathname; } catch {} let own = ''; try { own = new URL(page.url()).hostname; } catch {}
  if (held.items.length < 50) held.items.push({ method: q.method(), type: q.resourceType(), to: host === own ? p.slice(0, 120) : host, counter: COUNTERS.test(host) }); }
async function holdOpen({ url }) {
  await shut();
  const server = await chromium.launchServer({ ...BROWSER, headless: true });
  held = { server, on: false, items: [], live: null };
  const b = await chromium.connect(server.wsEndpoint());
  ctx = await b.newContext({ locale: 'en-GB', serviceWorkers: 'block', viewport: { width: 1000, height: 760 } }); profile = null; recording = false;
  await ctx.route('**/*', gate);
  // A line that stays open (a web socket and the like) can't be read here, so it can't be held back. If the page has
  // one open before she types, she doesn't press. One opened by the press itself goes nowhere.
  await ctx.routeWebSocket(/.*/, ws => { if (held?.on) { held.items.push({ method: 'OPEN', type: 'websocket', to: new URL(ws.url()).hostname, counter: false }); return; } if (held) held.live = 'web socket'; ws.connectToServer(); });
  await ctx.exposeBinding('__dorisLine', (src, kind) => { if (held && !held.on) held.live = kind; });
  await ctx.addInitScript(() => { for (const k of ['SharedWorker', 'WebTransport', 'RTCPeerConnection']) { const Real = window[k]; if (!Real) continue; window[k] = new Proxy(Real, { construct(T, args) { if (window.__dorisHold) throw new Error('not now'); try { window.__dorisLine(k); } catch {} return Reflect.construct(T, args); } }); } });
  page = await ctx.newPage(); wire(page);
  const g = await goto(url);
  return { ok: true, status: g.status, ms: g.ms, look: await look(), signals: signals.splice(0) };
}
async function hold() {
  if (!held || !page) throw new Error('the browser is not open for a held press');
  if (!held.live && page.workers().length) held.live = 'worker';
  if (held.live) return { ok: true, held: false, live: held.live };
  held.on = true; held.items = [];
  for (const f of page.frames()) await f.evaluate(() => { window.__dorisHold = true; }).catch(() => {});
  return { ok: true, held: true, live: null };
}

async function goto(url) {
  if (!allowed(url) && !(site && new URL(url).hostname.toLowerCase() === site && (new URL(url).pathname + '/').startsWith(scope + '/') && await isPublic(site))) throw new Error('that address is not on the approved list');
  signals = []; const t0 = Date.now();
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const ms = Date.now() - t0;
  await settle(); pageSteps = [];
  return { status: resp ? resp.status() : null, ms };
}
// Facts about the page in front of her, for a site test. phone: look at it about 390 px wide.
async function survey({ phone } = {}) {
  if (!page) throw new Error('the browser is not open');
  await page.setViewportSize(phone ? { width: 390, height: 844 } : (recording ? { width: 800, height: 900 } : { width: 1000, height: 760 }));
  await page.waitForTimeout(500);
  const f = await page.evaluate(() => {
    const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const clean = t => (t || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const links = [...document.querySelectorAll('a[href]')].filter(vis).map(a => { const r = a.getBoundingClientRect(); return { text: clean(a.innerText || a.getAttribute('aria-label')), href: a.href, box: [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)] }; });
    const unlabelled = [...document.querySelectorAll('input,select,textarea')].filter(e => e.type !== 'hidden' && !['submit', 'button'].includes(e.type) && vis(e)).filter(e => !(e.labels && [...e.labels].some(l => clean(l.innerText))) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(e => ({ kind: e.tagName.toLowerCase(), placeholder: clean(e.getAttribute('placeholder')), near: clean(e.previousElementSibling?.innerText || e.parentElement?.innerText).slice(0, 60) }));
    // a name a screen reader can say: its text, an image's alt text or an icon's title inside it, or a label pointed to
    const named = e => clean(e.innerText || e.value || e.getAttribute('aria-label') || e.getAttribute('title') || [...e.querySelectorAll('img[alt],svg title,[aria-label]')].map(x => x.getAttribute('alt') || x.getAttribute('aria-label') || x.textContent).join(' ') || (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.innerText || '').join(' '));
    const nameless = [...document.querySelectorAll('button,[role=button],input[type=submit],a[href]')].filter(vis).filter(e => !named(e)).length;
    // hidden on purpose (a skip link waiting off-screen, text only for screen readers): not something a visitor sees
    const hiddenOnPurpose = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || (r.width <= 2 && r.height <= 2) || /rect\(0|inset\(50%/.test(cs.clip + ' ' + cs.clipPath); };
    // inside a strip that scrolls sideways on its own (a swipe strip): meant to run past the edge
    const inStrip = e => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const ox = getComputedStyle(x).overflowX; if (/auto|scroll|hidden|clip/.test(ox) && x.scrollWidth > x.clientWidth + 2) return true; } return false; };
    // a link inside a sentence: the size of the text is fine (the target-size rule leaves these out)
    const inSentence = e => { if (e.tagName !== 'A' || getComputedStyle(e).display !== 'inline') return false; const p = e.closest('p,li,td,dd,blockquote,figcaption,label'); return !!p && clean(p.innerText).length > clean(e.innerText).length + 15; };
    const W = innerWidth;
    const sideways = document.documentElement.scrollWidth > W + 2;
    const cutOff = [...document.querySelectorAll('button,a[href],input,select,textarea,img,h1,h2,p')].filter(vis).filter(e => !hiddenOnPurpose(e) && !inStrip(e)).filter(e => { const r = e.getBoundingClientRect(); return r.right > W + 2 || r.left < -2; }).slice(0, 8).map(e => clean(e.innerText || e.value || e.getAttribute('alt') || e.tagName));
    const tinyAll = [...document.querySelectorAll('button,a[href],input[type=submit],input[type=checkbox],input[type=radio]')].filter(vis).filter(e => !hiddenOnPurpose(e) && !inSentence(e) && !(/checkbox|radio/.test(e.type) && e.labels && e.labels.length)).filter(e => { const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; });
    const tiny = tinyAll.slice(0, 8).map(e => clean(named(e) || e.type));   // the first few names; tinyCount is every one
    // what makes the page slide: the outermost thing that sticks out furthest, named so its owner can find it
    const wide = !sideways ? null : (() => {
      const right = e => e.getBoundingClientRect().right, out = [...document.body.querySelectorAll('*')].filter(e => right(e) > W + 2).slice(0, 1500).filter(vis).filter(e => !hiddenOnPurpose(e) && !inStrip(e));
      // no box is too wide, only the words in one: a long line of code, or one very long word
      const spills = e => getComputedStyle(e).overflowX === 'visible' && e.scrollWidth > e.clientWidth + 2 && e.getBoundingClientRect().left + e.scrollWidth > W + 2;
      if (!out.length) { const l = [...document.querySelectorAll('pre,p,h1,h2,h3,h4,li,td,th,a,button,label,blockquote,dd')].filter(vis).filter(e => !hiddenOnPurpose(e) && !inStrip(e) && spills(e)).slice(0, 50), e = l.find(x => !l.some(y => y !== x && x.contains(y))); if (!e) return null; return { kind: e.tagName === 'PRE' ? 'block of code' : 'text', name: '', starts: clean(e.innerText).split(' ').slice(0, 6).join(' ').slice(0, 50) }; }
      const far = Math.max(...out.map(right)), set = new Set(out), e = out.find(x => right(x) >= far - 2 && !set.has(x.parentElement)) || out.find(x => right(x) >= far - 2);
      if (e.querySelector('h1') || e.innerText?.length > document.body.innerText.length * 0.6) return { kind: 'page' };   // the whole page is that wide: nothing to point at
      const tag = e.tagName.toLowerCase(), kind = { table: 'table', img: 'picture', svg: 'picture', picture: 'picture', video: 'video', iframe: 'frame', pre: 'block of code', code: 'block of code', form: 'form', ul: 'list', ol: 'list', nav: 'menu', button: 'button', a: 'link', input: 'box', select: 'box', textarea: 'box' }[tag] || (/^(h\d|p|span|blockquote)$/.test(tag) ? 'text' : 'part');
      return { kind, name: clean(e.querySelector('caption,legend,h2,h3,h4')?.innerText || e.getAttribute('aria-label') || e.getAttribute('alt')).slice(0, 50), starts: clean(e.querySelector('th,td,li')?.innerText || e.innerText).split(' ').slice(0, 6).join(' ').slice(0, 50) };
    })();
    return { width: W, links, unlabelled, nameless, sideways, wide, scrollWidth: document.documentElement.scrollWidth, cutOff, tiny, tinyCount: tinyAll.length };
  });
  const png = phone ? (await page.screenshot({ type: 'png', fullPage: true })).toString('base64') : undefined;
  const jpeg = phone ? (await page.screenshot({ type: 'jpeg', quality: 90, fullPage: true })).toString('base64') : undefined;   // full width too, for a page that slides sideways
  if (phone) await page.setViewportSize(recording ? { width: 800, height: 900 } : { width: 1000, height: 760 });
  return { ok: true, facts: f, png, jpeg, address: new URL(page.url()).pathname };
}
async function settle() { await page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {}); if (site) await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(600); }

// What a person would see. Fields get their visible label only (label, placeholder, aria-label), never hidden attributes.
async function look() {
  if (!page) return { open: false };
  const s = await page.evaluate(() => {
    const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const clean = t => (t || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    document.querySelectorAll('[data-doris-ref]').forEach(e => e.removeAttribute('data-doris-ref'));
    const els = []; let n = 0;
    for (const e of document.querySelectorAll('a[href],button,input,select,textarea,[role=button]')) {
      if (e.type === 'hidden' || !vis(e) || e.disabled) continue;
      const ref = 'e' + (++n); e.setAttribute('data-doris-ref', ref);
      const tag = e.tagName.toLowerCase(), type = (e.getAttribute('type') || '').toLowerCase();
      let kind = tag === 'a' ? 'link' : tag === 'select' ? 'dropdown' : tag === 'textarea' ? 'text box' : tag === 'input' ? (['checkbox', 'radio'].includes(type) ? type : ['submit', 'button'].includes(type) ? 'button' : 'text box') : 'button';
      const labels = e.labels ? [...e.labels].map(l => clean(l.innerText)).filter(Boolean) : [];
      let label = kind === 'link' || kind === 'button' ? clean(e.innerText || e.value || e.getAttribute('aria-label')) : clean(labels.join(' ') || e.getAttribute('aria-label') || e.getAttribute('placeholder'));
      const x = { ref, kind, label };
      if (kind === 'text box') { x.value = clean(e.value); if (type === 'password') x.secret = true; if (type === 'search' || e.getAttribute('role') === 'searchbox' || e.closest('[role=search]') || /search|find|filter/i.test(label || '')) x.search = true; }
      // facts for filling a form properly: the box's type, whether it must be filled, its limits, and which form it is in
      if (tag === 'input' || tag === 'textarea' || tag === 'select') { x.type = tag === 'input' ? (type || 'text') : tag; if (e.required) x.required = true; if (e.min) x.min = e.min; if (e.max) x.max = e.max; if (kind === 'radio') x.group = e.name || ''; }
      if (kind === 'button') x.submit = tag === 'button' ? (e.type || 'submit') === 'submit' : type === 'submit';
      const f = e.form || e.closest('form'); x.form = f ? [...document.forms].indexOf(f) : -1;
      // card boxes: never typed in (safety, so the autocomplete name and id are read here, but never shown)
      if (kind === 'text box' && (/^cc-/.test(e.getAttribute('autocomplete') || '') || /card.?(number|no\b)|cardnumber|\bcvc\b|\bcvv\b|security code|expir|exp.?date|name on card/i.test([label, e.name, e.id, e.getAttribute('autocomplete')].join(' ')))) x.card = true;
      if (kind === 'checkbox' || kind === 'radio') x.checked = e.checked;
      if (kind === 'dropdown') { x.value = clean(e.options[e.selectedIndex]?.text); x.options = [...e.options].map(o => clean(o.text)); }
      els.push(x);
    }
    return { title: document.title, text: clean(document.body.innerText).length ? document.body.innerText.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000) : '', elements: els };
  });
  const u = new URL(page.url());
  s.address = u.pathname + u.search; s.open = true;
  s.hash = require('crypto').createHash('sha1').update(s.address + s.text + JSON.stringify(s.elements.map(e => [e.label, e.value, e.checked]))).digest('hex').slice(0, 12);
  return s;
}

// A selector that will still find the same thing after a rewind, when the refs are gone.
async function selectorFor(ref) {
  return page.evaluate(ref => {
    const e = document.querySelector(`[data-doris-ref="${ref}"]`); if (!e) return null;
    const q = s => document.querySelectorAll(s).length === 1 ? s : null;
    if (e.id && q('#' + CSS.escape(e.id))) return '#' + CSS.escape(e.id);
    const tag = e.tagName.toLowerCase();
    if (e.name) { const s = `${tag}[name="${e.name}"]` + (e.type === 'radio' ? `[value="${e.value}"]` : ''); if (q(s)) return s; }
    const parts = []; let x = e;
    while (x && x !== document.body) { const p = x.parentElement; const same = [...p.children].filter(c => c.tagName === x.tagName); parts.unshift(x.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(x) + 1})` : '')); x = p; }
    return 'body > ' + parts.join(' > ');
  }, ref);
}

async function perform(step) {
  const el = page.locator(step.sel).first();
  if (step.do === 'click') await el.click({ timeout: 6000 });
  else if (step.do === 'type') await el.fill(String(step.text ?? ''), { timeout: 6000 });
  else if (step.do === 'select') { try { await el.selectOption({ label: String(step.text) }, { timeout: 6000 }); } catch { await el.selectOption(String(step.text), { timeout: 6000 }); } }
  else if (step.do === 'check') await el.check({ timeout: 6000 });
  else throw new Error('unknown action ' + step.do);
}

async function act({ kind, ref, text }) {
  if (!page) throw new Error('the browser is not open');
  if (!['click', 'type', 'select', 'check', 'doubleclick', 'back', 'forward', 'reload'].includes(kind)) throw new Error('unknown action ' + kind);
  signals = [];
  if (['back', 'forward', 'reload'].includes(kind)) {   // browser buttons: no element needed
    const b = await look(); const n0 = navs; const t0 = Date.now(); let error = null;
    try { if (kind === 'back') await page.goBack({ timeout: 15000 }); else if (kind === 'forward') await page.goForward({ timeout: 15000 }); else await page.reload({ timeout: 15000 }); } catch (e) { error = e.message.split('\n')[0]; }
    await settle(); const after = await look(); pageSteps = [];
    return { ok: !error, error, step: { do: kind }, navigated: navs !== n0, changed: after.hash !== b.hash, look: after, ms: Date.now() - t0, signals: signals.splice(0) };
  }
  const before = await look();
  const target = before.elements.find(e => e.ref === ref); if (!target) return { ok: false, error: `there is nothing called ${ref} on this page`, look: before };
  const sel = await selectorFor(ref);
  const step = { do: kind, sel, text: text ?? null, label: target.label, kind: target.kind };
  let rec = null;
  if (recording) {   // the box of the thing she uses, in page pixels before scaling, scroll included
    const b = await page.locator(sel).first().boundingBox().catch(() => null);
    const [sx, sy] = await page.evaluate(() => [scrollX, scrollY]);
    rec = { before: await full(), box: b ? [Math.round(b.x + sx), Math.round(b.y + sy), Math.round(b.width), Math.round(b.height)] : null };
  }
  const n0 = navs; let error = null; const t0 = Date.now();
  try { if (kind === 'doubleclick') await page.locator(sel).first().dblclick({ timeout: 6000, noWaitAfter: true }); else await perform(step); } catch (e) { error = e.message.split('\n')[0]; }
  await settle();
  const navigated = navs !== n0;
  // a press on a form the browser itself refused (a required box, a wrong email): it shows its own small bubble
  let bubble = [];
  if ((kind === 'click' || kind === 'doubleclick') && !navigated) bubble = await page.evaluate(sel => { const b = document.querySelector(sel); const f = b && (b.form || b.closest('form')); if (!f) return [];
    return [...f.elements].filter(e => e.willValidate && !e.validity.valid && e.validationMessage).slice(0, 5).map(e => ({ label: (e.labels && e.labels[0] ? e.labels[0].innerText : e.getAttribute('aria-label') || e.getAttribute('placeholder') || '').trim().slice(0, 60), message: e.validationMessage.slice(0, 120) })); }, sel).catch(() => []);
  const after = await look();
  if (!error && kind !== 'doubleclick') { if (navigated) pageSteps = []; else pageSteps.push(step); }
  if (rec) rec.after = await full();
  return { ok: !error, error, step, navigated, changed: after.hash !== before.hash, look: after, rec, ms: Date.now() - t0, signals: signals.splice(0), bubble };
}

const full = async () => (await page.screenshot({ type: 'png', fullPage: true })).toString('base64');
async function replay(steps) {
  const done = [];
  for (const s of steps) { await perform(s); await settle(); done.push(s.label || s.sel); }
  pageSteps = steps.slice();
  return done;
}
// After a replay: is every value she typed, chose or ticked really in place again?
async function verify(steps) {
  const out = [];
  for (const s of steps) {
    if (s.do === 'click') continue;
    const el = page.locator(s.sel).first(); let ok = false, saw = null;
    try {
      if (s.do === 'type') { saw = await el.inputValue({ timeout: 3000 }); ok = saw === String(s.text ?? ''); }
      if (s.do === 'select') { saw = await el.evaluate(e => e.options[e.selectedIndex]?.text); ok = saw === String(s.text) || (await el.inputValue()) === String(s.text); }
      if (s.do === 'check') { saw = await el.isChecked(); ok = saw === true; }
    } catch (e) { saw = 'missing'; }
    out.push({ label: s.label, ok, saw });
  }
  return { all: out.every(x => x.ok), checked: out.length, items: out };
}

async function save({ comment }) {
  if (!page) throw new Error('the browser is not open');
  const url = page.url(), steps = pageSteps.slice(), prof = profile, rec = recording, name = SAVE_PREFIX + String(comment || Date.now()).replace(/[^\w-]/g, '').slice(0, 60);
  const t0 = Date.now();
  await shut(); execFileSync('sync');
  const r = await run('sprite-env', ['checkpoint', 'create', '--comment', name]);
  const ms = Date.now() - t0;
  let id = null;
  if (r.code === 0) { const l = await run('sprite-env', ['checkpoint', 'list']); try { id = JSON.parse(l.out).checkpoints.find(c => c.name === name)?.local_id || null; } catch {} }
  await launch(prof, rec); await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); await settle(); pageSteps = [];
  const replayed = await replay(steps);
  if (r.code !== 0 || !id) return { ok: false, error: 'the save did not work: ' + (r.err || r.out).slice(0, 300), look: await look() };
  return { ok: true, id, name, url, steps, ms, replayed, look: await look() };
}

async function forget({ id }) {
  if (!/^v\d+$/.test(id || '')) throw new Error('which save?');
  const l = await run('sprite-env', ['checkpoint', 'list']);
  const c = JSON.parse(l.out).checkpoints.find(x => x.local_id === id);
  if (!c || !String(c.name).startsWith(SAVE_PREFIX)) return { ok: false, error: 'that save is not one of hers' };
  const r = await run('sprite-env', ['checkpoint', 'delete', id]);
  return { ok: r.code === 0, error: r.code ? (r.err || r.out).slice(0, 300) : null };
}

// site: the host of a website the front desk has checked; anything else turns site mode off
async function aim(b) { if (b.site) { const h = String(b.site).toLowerCase(); if (!(await isPublic(h))) throw new Error('that site is not a public address'); site = h; scope = String(b.scope || '').replace(/\/+$/, ''); } else { site = null; scope = ''; } }
const routes = {
  'GET /status': async () => ({ ok: true, boot: BOOT, uptime: uptime(), open: !!page, address: page ? new URL(page.url()).pathname : null, allow: ALLOW }),
  'POST /open': async b => {
    await aim(b);
    await launch(b.profile, b.record); const g = await goto(b.url); return { ok: true, status: g.status, ms: g.ms, look: await look(), png: recording ? await full() : undefined, signals: signals.splice(0) }; },
  'POST /survey': survey,
  'POST /capture': async () => { if (!page) throw new Error('the browser is not open'); return { ok: true, png: await full() }; },
  'POST /look': async () => ({ ok: true, look: await look() }),
  'POST /act': act,
  'POST /shot': async b => {
    if (!page) throw new Error('the browser is not open'); const q = Math.min(95, Math.max(30, Number(b?.quality) || 60));
    // places: where each box, button and link is, in the picture's own pixels (CSS px; full: from the page's top left)
    const places = b?.places ? await page.evaluate(full => [...document.querySelectorAll('input,select,textarea,button,a[href],[role=button]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.type !== 'hidden'; }).slice(0, 80).map(e => { const r = e.getBoundingClientRect(); const lab = e.labels && e.labels[0] ? e.labels[0].innerText : ''; return { kind: e.tagName.toLowerCase() === 'a' ? 'link' : /button|submit/.test(e.type) || e.tagName === 'BUTTON' ? 'button' : 'box', label: (lab || e.innerText || e.value || e.getAttribute('aria-label') || e.getAttribute('placeholder') || '').trim().slice(0, 60), x: Math.round(r.left + (full ? scrollX : 0)), y: Math.round(r.top + (full ? scrollY : 0)), w: Math.round(r.width), h: Math.round(r.height) }; }), !!b.full) : undefined;
    const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }));
    return { ok: true, jpeg: (await page.screenshot({ type: 'jpeg', quality: q, fullPage: !!b?.full })).toString('base64'), places, size };
  },
  'POST /save': save,
  'POST /rewind': async b => {
    if (!/^v\d+$/.test(b.to || '')) throw new Error('which save?');
    const l = await run('sprite-env', ['checkpoint', 'list']);
    const c = JSON.parse(l.out).checkpoints.find(x => x.local_id === b.to);
    if (!c || !String(c.name).startsWith(SAVE_PREFIX)) return { ok: false, error: 'she only rewinds to her own saves' };
    await shut(); execFileSync('sync');
    setTimeout(() => execFile('sprite-env', ['checkpoint', 'restore', b.to], () => {}), 300);
    return { ok: true, rewinding: b.to, boot: BOOT };
  },
  'POST /resume': async b => { await aim(b); await launch(b.profile, b.record); await goto(b.url); const steps = Array.isArray(b.steps) ? b.steps : []; const replayed = await replay(steps); return { ok: true, replayed, verified: await verify(steps), look: await look() }; },
  'POST /forget': forget,
  'POST /close': async b => { await shut(); if (b?.forget && /^morning-[\w-]{1,40}$/.test(b.forget)) fs.rmSync(path.join(HOME, b.forget), { recursive: true, force: true }); return { ok: true }; },
  'POST /hold-open': async b => { await aim(b); return holdOpen(b); },
  'POST /hold': hold,
  'POST /held': async () => ({ ok: !!held, items: held ? held.items.slice() : [] }),
  'POST /hold-close': async () => { await shut(); return { ok: true }; },
};

// Only the front desk may call her hands: it sends the key in hands-key (the same file on both machines, never in
// the code). While key-required is absent (during a changeover), a call without a key is still let through and noted;
// a wrong key never is.
const KEY_FILE = path.join(__dirname, 'hands-key'), KEY_REQUIRED = path.join(__dirname, 'hands-key-required');
const keyOk = req => { let k = ''; try { k = fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch {} const given = String(req.headers['x-doris-key'] || '');
  if (!given) return !fs.existsSync(KEY_REQUIRED) && (console.log('a call without the key (allowed until key-required is set)'), true);
  return !!k && given.length === k.length && require('crypto').timingSafeEqual(Buffer.from(given), Buffer.from(k)); };
let queue = Promise.resolve();
http.createServer((req, res) => {
  if (!keyOk(req)) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end('{"ok":false,"error":"no"}'); }
  let d = ''; req.on('data', c => { d += c; if (d.length > 2e5) req.destroy(); });
  req.on('end', () => {
    queue = queue.then(async () => {
      const route = routes[`${req.method} ${new URL(req.url, 'http://x').pathname}`];
      let code = 200, out;
      try { if (!route) { code = 404; out = { ok: false, error: 'unknown' }; } else out = await route(d ? JSON.parse(d) : {}); }
      catch (e) { code = 500; out = { ok: false, error: e.message.split('\n')[0] }; }
      res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
    });
  });
}).listen(PORT, () => console.log(`hands ready on ${PORT}, boot ${BOOT.slice(0, 8)}, approved: ${ALLOW.join(', ')}`));
