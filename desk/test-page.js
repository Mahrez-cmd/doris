// Looks at every screen of the page in a real browser, against a pretend desk (test-page-server.js), so no site is
// tested and no test is used up. At five sizes it checks what Doris would check on anyone's site: nothing slides
// sideways, buttons and links are easy to tap, text is easy to read, every picture loads, nothing is cut off, and
// movement stops for people who have asked for less of it. Then it walks one whole visit with the keyboard and mouse.
// Usage (on the front desk): node desk/test-page.js OUTDIR [scene…]   pictures of each screen go in OUTDIR
// The page that's really online, looked at and not used:  PAGE_LIVE=https://… node desk/test-page.js OUTDIR
// With PAGE_PRESS=1 it also presses "Break something and send her round" once: a real visit to our own sample site, one of the day's five.
'use strict';
const fs = require('fs'), path = require('path');
process.env.PAGE_SPEED = process.env.PAGE_SPEED || '25';
const { chromium } = require('playwright'), pretend = require('./test-page-server');
const OUT = process.argv[2] || '/tmp/doris-page', ONLY = process.argv.slice(3); fs.mkdirSync(OUT, { recursive: true });
const SIZES = [[360, 740], [390, 844], [768, 1024], [1366, 768], [1920, 1080]], PICTURED = [390, 1366, 1920];
const nap = ms => new Promise(ok => setTimeout(ok, ms));
let fails = 0; const fail = (where, what) => { fails++; console.log('FAIL', where, what); }, pass = what => console.log('PASS', what), check = (ok, what, more = '') => ok ? pass(what) : fail('walk', what + (more ? ` (${more})` : ''));

// runs inside the page: what a careful visitor would trip over
function look() {
  const out = [], seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > .05; }, name = e => (e.getAttribute('aria-label') || e.innerText || e.id || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 40), W = document.documentElement.clientWidth;
  const slide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth); if (slide > W + 1) out.push(`the page slides sideways: ${slide} px wide on ${W}`);
  const root = document.querySelector('#asker[open]') || document.body, all = [...root.querySelectorAll('*')].filter(e => seen(e) && !e.closest('.sr,.skip,svg,.pic,.shotlet,.hills,.stand,.knitter img,canvas') && (root !== document.body || !e.closest('dialog')));
  for (const e of all) { const r = e.getBoundingClientRect(); if (r.right > W + 1 || r.left < -1) out.push(`past the edge: ${name(e)} (${Math.round(r.left)} to ${Math.round(r.right)} of ${W})`); }
  for (const e of all.filter(e => e.matches('a[href],button,input:not([type=radio]),summary,.pick label'))) { const r = e.getBoundingClientRect(), inText = e.matches('a') && getComputedStyle(e).display === 'inline'; if (r.height < (inText ? 18 : 43.5) || (r.width < 43.5 && !inText)) out.push(`hard to tap: ${name(e)} (${Math.round(r.width)} by ${Math.round(r.height)} px)`); if (!name(e)) out.push('a button with no name'); }
  // text against what is behind it: the nearest solid colour (wool counts as its own colour; its pale stitches are allowed for by asking for more)
  const rgb = c => { const m = c.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0]; return { c: m.slice(0, 3), a: m[3] === undefined ? 1 : m[3] }; }, lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const behind = e => { const over = []; let wool = false; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x), b = rgb(s.backgroundColor); if (x.matches('.wool')) wool = true; if (b.a > 0) over.push(b); if (b.a === 1) break; } let c = [255, 255, 255]; for (const b of over.reverse()) c = c.map((v, i) => v * (1 - b.a) + b.c[i] * b.a); return { c, wool }; };
  for (const e of all) { const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!own || e.closest('[disabled]')) continue; const s = getComputedStyle(e), t = rgb(s.color), b = behind(e), size = parseFloat(s.fontSize); if (!size) continue; const op = +s.opacity * (+getComputedStyle(e.parentElement).opacity || 1), text = t.c.map((v, i) => v * op + b.c[i] * (1 - op)), A = lum(text), B = lum(b.c), k = (Math.max(A, B) + .05) / (Math.min(A, B) + .05), big = size >= 24 || (size >= 18.6 && +s.fontWeight >= 700), need = big ? 3 : b.wool ? 5 : 4.5; if (k < need) out.push(`hard to read: "${e.innerText.trim().slice(0, 40)}" ${k.toFixed(2)} to 1, wants ${need}`); if (size < 15) out.push(`small text: "${e.innerText.trim().slice(0, 40)}" ${size} px`); if (e.scrollWidth > e.clientWidth + 2 && s.overflowX === 'hidden') out.push(`cut off: ${name(e)}`); }
  for (const i of root.querySelectorAll('img')) if (seen(i) && i.complete && !i.naturalWidth) out.push('a picture did not load: ' + i.getAttribute('src'));
  // a drawing given a width but not its own height leaves a tall empty box round it
  for (const i of root.querySelectorAll('img')) { if (!seen(i) || !i.naturalWidth || !i.naturalHeight || getComputedStyle(i).objectFit !== 'fill') continue; const w = i.offsetWidth, h = i.offsetHeight, want = w * i.naturalHeight / i.naturalWidth; if (Math.abs(h - want) > Math.max(6, want * .08)) out.push(`a picture out of shape: ${i.getAttribute('src').split('/').pop()} is ${w} by ${h} px, wants ${w} by ${Math.round(want)}`); }
  // a speech box is as tall as her words or her picture, and no taller
  for (const e of root.querySelectorAll('.quote,.say-it p,.offer .who')) { if (!seen(e)) continue; const r = document.createRange(); r.selectNodeContents(e); const words = [...e.querySelectorAll('span,p,h2'), e].filter(x => [...x.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(x => { const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); }), text = words.length ? Math.max(...words.map(g => g.bottom)) - Math.min(...words.map(g => g.top)) : 0, img = e.querySelector('img'), pic = img?.naturalWidth ? img.offsetWidth * img.naturalHeight / img.naturalWidth : 0, h = e.getBoundingClientRect().height, need = Math.max(text, pic, 44); if (h > need + 56) out.push(`a speech box ${Math.round(h)} px tall, and her words and picture need ${Math.round(need)}`); }
  // what a screen opens with has nothing lying over it
  if (document.elementFromPoint && scrollY < 4 && root === document.body) for (const e of document.querySelectorAll('#app .head h1,#app .head .lede,#app .head .quote,#app .head button,#app .head a')) { if (!seen(e)) continue; const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (y > innerHeight) continue; const t = document.elementFromPoint(x, y); if (t && !e.contains(t) && !t.contains(e)) out.push(`covered: "${name(e)}" lies under "${name(t)}"`); }
  // no words lie over her, and on a computer the scarf comes from her hands, level with her jumper
  { const c = document.getElementById('scarf'), her = document.querySelector('.knitter img')?.getBoundingClientRect(); if (c && her && c.getBoundingClientRect().width) { const b = c.getBoundingClientRect(); if (!her.width) out.push('she is missing from her own screen'); const x = b.left + +c.dataset.front, mid = b.top + b.height / 2; if (W >= 980 && !(x > her.left && x < her.left + her.width * .5)) out.push(`the scarf ends at ${Math.round(x)}, and she stands from ${Math.round(her.left)} to ${Math.round(her.right)}`); if (W >= 980) if (mid < her.top + her.height * .28 || mid > her.top + her.height * .75) out.push(`the scarf is not level with her: its middle is ${Math.round((mid - her.top) / her.height * 100)}% of the way down her`); if (W < 980) { const s = document.querySelector('.show').getBoundingClientRect(); if (Math.abs(s.bottom - her.bottom) > 3) out.push(`she is cut off ${Math.round(s.bottom - her.bottom)} px above the edge of her scene`); } for (const e of document.querySelectorAll('.show h1,.show .try,.show .label,.show .tally,.show .leave')) { const g = document.createRange(); g.selectNodeContents(e); const r = (e.matches('h1,.try') ? g : e).getBoundingClientRect(); if (r.width && r.right > her.left && r.bottom > her.top && r.top < her.bottom) out.push(`words lie over her: ${name(e)}`); } } }
  // each morning's name stands under its own square
  for (const w of root.querySelectorAll('.week')) { if (!seen(w)) continue; const W = w.getBoundingClientRect().width, li = [...w.querySelectorAll('li')], c = w.querySelector('canvas').getBoundingClientRect(); if (li.length && Math.abs(c.width - W) > 4) out.push(`her week is ${Math.round(c.width)} px wide and its names ${Math.round(W)}`); for (const l of li) { const g = document.createRange(); g.selectNodeContents(l); if (g.getBoundingClientRect().width > l.getBoundingClientRect().width + 1) out.push(`a morning's name is wider than its square: ${name(l)}`); } const knit = li.length * (c.height - 12) / 14 * 16 * .9 + 8; if (li.length && Math.abs(knit - W) > W * .05) out.push(`her squares are ${Math.round(knit)} px wide and their names ${Math.round(W)}`); }   // 14 stitches across a square, 16 along it: see wool.js
  // the bar along the top, and the bar that stays at the bottom
  const top = [...document.querySelectorAll('.top > *')].filter(seen).map(e => e.getBoundingClientRect()); top.forEach((a, i) => { const b = top[i + 1]; if (b && (a.right > b.left + 1 || Math.abs(a.top + a.height / 2 - b.top - b.height / 2) > 6)) out.push('the top bar is crowded'); });
  const h = document.querySelectorAll('#app h1'); if (h.length !== 1) out.push(`${h.length} main headings`);
  const ids = [...document.querySelectorAll('[id]')].map(e => e.id), twice = ids.find((x, i) => ids.indexOf(x) !== i); if (twice) out.push('the same id twice: ' + twice);
  if (!document.fonts.check('20px Titan') || !document.fonts.check('17px Atkinson')) out.push('her lettering did not load');
  return out;
}

async function screens(b, port, scenes, [w, h]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700, deviceScaleFactor: w < 700 ? 2 : 1 });
  for (const s of scenes) {
    const p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !(s === 'list-in-words' && /test\/latest/.test(m.location?.().url || ''))) errors.push(`${m.text()} ${m.location?.().url || ''}`); });   // that scene is a list with no record behind it, and the page asking once is right
    await p.goto(`http://localhost:${port}/?scene=${s}`); await p.waitForFunction(() => !!document.documentElement.dataset.at && !!document.querySelector('#app h1[tabindex]')); await p.evaluate(() => document.fonts.ready);
    if (/^chat/.test(s)) await p.click('#talk'); if (s === 'shop') await p.click('#behind > summary');
    await p.evaluate(async () => { for (const i of document.querySelectorAll('#app img')) i.loading = 'eager'; await Promise.all([...document.querySelectorAll('#app img')].map(i => i.complete ? 0 : new Promise(ok => { i.onload = i.onerror = ok; setTimeout(ok, 4000); }))); await Promise.race([Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().endTime < 5000).map(a => a.finished.catch(() => {}))), new Promise(ok => setTimeout(ok, 1500))]); }); await nap(150);   // once everything that moves in has settled
    if (s === 'queue-asked' && await p.evaluate(() => document.documentElement.dataset.at) !== 'queue') fail(`${s} ${w}`, 'a question while waiting takes the queue off the screen');
    for (const x of await p.evaluate(look)) fail(`${s} ${w}`, x);
    if (errors.length) fail(`${s} ${w}`, 'errors in the page: ' + errors.slice(0, 2).join(' | '));
    if (PICTURED.includes(w)) { await p.screenshot({ path: path.join(OUT, `${s}-${w}.jpg`), type: 'jpeg', quality: 80 }); if (/^(start|list|after|mornings-new|watch-found|example|shop)$/.test(s)) await p.screenshot({ path: path.join(OUT, `${s}-${w}-whole.jpg`), type: 'jpeg', quality: 75, fullPage: true }); }
    await p.close();
  }
  await c.close(); console.log(`looked at ${scenes.length} screens at ${w} px`);
}

async function walk(b, port, [w, h]) {
  const c = await b.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
  const at = () => p.evaluate(() => document.documentElement.dataset.at), till = async (s, ms = 60000) => { await p.waitForFunction(x => document.documentElement.dataset.at === x, s, { timeout: ms }).catch(() => {}); return (await at()) === s; };
  await p.goto(`http://localhost:${port}/?scene=live`); await till('start');
  await p.focus('#text'); await p.keyboard.press('Enter'); check(/Paste your website/.test(await p.innerText('#linkerr')), `${w}: an empty link gets a clear message`);
  await p.fill('#text', 'my booking site'); await p.keyboard.press('Enter'); check(/isn’t a web address/.test(await p.innerText('#linkerr')), `${w}: words that are no link get a clear message`);
  await p.fill('#text', 'snipandstyle.example'); await p.click('#say button[type=submit]'); check(await till('code'), `${w}: a link leads to the code`);
  await p.click('[data-do=there]'); await p.waitForFunction(() => /can’t find the code yet/.test(document.getElementById('app').innerText), null, { timeout: 15000 }).catch(() => {}); check(/can’t find the code yet/.test(await p.innerText('#app')), `${w}: pressed too soon, she says so`);
  await p.evaluate(() => fetch('/site/v/x/keeper', { method: 'POST', body: new URLSearchParams({ verify: 'x' }) })); await p.click('[data-do=there]'); check(await till('testing'), `${w}: the test starts`); await nap(1500); await p.screenshot({ path: path.join(OUT, `walk-testing-${w}.jpg`), type: 'jpeg', quality: 80 });
  check(await till('list'), `${w}: her list opens by itself`); await p.waitForSelector('.bug');
  await p.focus('.bug[data-n="4"]'); await p.keyboard.press('Enter'); check(await p.isVisible('#list-4'), `${w}: a bug opens from the keyboard`);
  await p.click('#list-4 [data-do=zoom]'); check(await p.isVisible('#zoom img'), `${w}: its picture opens whole`); await p.keyboard.press('Escape'); check(!(await p.isVisible('#zoom img')), `${w}: and Escape closes it`);
  await p.click('#talk'); await p.fill('#question', 'Why did it fail?'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /It was the long name/.test(document.getElementById('log').innerText), null, { timeout: 15000 }).catch(() => {}); check(/It was the long name/.test(await p.innerText('#log')), `${w}: she answers a question`); await p.keyboard.press('Escape');
  await p.click('[data-do=recheck]'); check(await till('after'), `${w}: check again leads to what is fixed`);
  await p.click('[data-do=take]'); check(await till('mornings'), `${w}: she takes the site on`); await p.click('[data-do=round]'); await p.waitForSelector('#letter', { timeout: 30000 }).catch(() => {}); check(await p.isVisible('#letter'), `${w}: her letter comes`);
  await p.click('[data-do=stop]'); await p.waitForFunction(() => /yours again/.test(document.querySelector('#app h1').innerText), null, { timeout: 15000 }).catch(() => {}); check(/yours again/.test(await p.innerText('#app h1')), `${w}: one press stops her`);
  await p.evaluate(() => { location.hash = '#watch'; }); await till('watch'); await p.click('#house button'); await p.waitForFunction(() => /She found it/.test(document.querySelector('#app h1').innerText), null, { timeout: 30000 }).catch(() => {}); check(/She found it/.test(await p.innerText('#app h1')), `${w}: the judge's one press ends in a letter`);
  check(!errors.length, `${w}: no errors on the way`, errors.slice(0, 2).join(' | ')); await c.close();
}

async function still(b, port) {   // for people who have asked their device for less movement
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }), p = await c.newPage(); await p.goto(`http://localhost:${port}/?scene=trying`); await p.waitForSelector('#scarf'); await nap(800);
  const moving = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), one = await p.evaluate(() => document.getElementById('scarf').toDataURL()); await nap(700); const two = await p.evaluate(() => document.getElementById('scarf').toDataURL());
  check(!moving && one === two, 'with less movement asked for, nothing moves', `${moving} moving, scarf ${one === two ? 'still' : 'moving'}`);
  await p.evaluate(() => { location.hash = '#start'; }); await p.waitForFunction(() => document.documentElement.dataset.at === 'start'); await p.evaluate(() => { location.hash = '#now'; }); await p.waitForSelector('#scarf'); await nap(400);
  check(await p.evaluate(() => document.getElementById('scarf').toDataURL()) === one, 'and her scarf is still there after a look elsewhere'); await c.close();
}

// the page that's online: its front, the example and the morning visit, at two sizes. It sends nothing, unless asked to press the one button.
async function online(b, base) {
  for (const [w, h] of [[390, 844], [1366, 768]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700, deviceScaleFactor: w < 700 ? 2 : 1 }), p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location?.().url || ''}`); });
    for (const [at, hash] of [['start', ''], ['example', '#example'], ['watch', '#watch']]) {
      if (at === 'start') await p.goto(base); else await p.evaluate(x => { location.hash = x; }, hash);
      const there = await p.waitForFunction(x => document.documentElement.dataset.at === x, at, { timeout: 20000 }).then(() => true, () => false); check(there, `${w}: ${at} opens`); if (!there) continue;
      await p.evaluate(() => document.fonts.ready); await nap(1200); for (const x of await p.evaluate(look)) fail(`online ${at} ${w}`, x); await p.screenshot({ path: path.join(OUT, `online-${at}-${w}.jpg`), type: 'jpeg', quality: 80 });
    }
    if (process.env.PAGE_PRESS && w === 390 && await p.locator('#house .btn').count()) {
      await p.click('#house .btn'); const h1 = () => p.innerText('#app h1'), done = await p.waitForFunction(() => /She (found|missed) it|on her\./.test(document.querySelector('#app h1').innerText), null, { timeout: 240000 }).then(() => true, () => false);
      check(done && /She found it/.test(await h1()) && await p.isVisible('#letter'), `${w}: one press ends in her letter`, await h1()); await p.screenshot({ path: path.join(OUT, `online-letter-${w}.jpg`), type: 'jpeg', quality: 80 });
    }
    check(!errors.length, `${w}: no errors on the page`, errors.slice(0, 3).join(' | ')); await c.close();
  }
}

// a few at a time: quick, without slowing the computer so much that a timing goes wrong
async function some(jobs, n) { const left = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { while (left.length) await left.shift()(); })); }

(async () => {
  if (process.env.PAGE_LIVE) { const b = await chromium.launch({ channel: 'chromium' }); await online(b, process.env.PAGE_LIVE); await b.close(); console.log(`RESULT page-online ${fails ? `FAIL (${fails})` : 'PASS'}: ${process.env.PAGE_LIVE}, pictures in ${OUT}`); process.exit(fails ? 1 : 0); }
  const t0 = Date.now(), { server, port } = await pretend.start(0), b = await chromium.launch({ channel: 'chromium' }), scenes = ONLY.length ? ONLY : pretend.SCENES;
  const PART = process.env.PAGE_PART?.split(','), sizes = SIZES.filter(s => !PART || PART.includes(String(s[0]))), has = x => PART ? PART.includes(x) : !ONLY.length;   // PAGE_PART=390,768 or walk or still, or some of each: only those parts
  await some(sizes.map(s => () => screens(b, port, scenes, s)), 3);
  await some([...(has('walk') ? [() => walk(b, port, [390, 844]), () => walk(b, port, [1366, 768])] : []), ...(has('still') ? [() => still(b, port)] : [])], 3);
  await b.close(); server.close(); server.closeAllConnections();
  console.log(`RESULT page-screens ${fails ? `FAIL (${fails})` : 'PASS'}: ${sizes.length ? `${scenes.length} screens at ${sizes.length} sizes` : 'the walks'} in ${Math.round((Date.now() - t0) / 1000)} s, pictures in ${OUT}`); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
