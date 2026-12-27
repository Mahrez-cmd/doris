// Records one real run for the film, on the front desk, through the real chat page and its buttons.
// Before the run: the phone problem is left broken, the other two are switched to fixed. Doris is not told.
// Pictures: the chat page at 390 x 480, scale 4; the shopkeeper panel at 800 wide, scale 3; and an uncut
// video of the chat page at 1280 x 720. Her own browser pictures are taken by her hands, in record mode.
// Usage (on the front desk): node desk/record-run.js
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const report = require('./report');
const DESK = 'http://127.0.0.1:8080', DATA = path.join(__dirname, '..', 'data');
const token = fs.readFileSync(path.join(DATA, 'revisit-token'), 'utf8').trim();
const nap = ms => new Promise(ok => setTimeout(ok, ms));

(async () => {
  const browser = await chromium.launch({ channel: 'chromium' });
  const chat = await browser.newContext({ viewport: { width: 390, height: 480 }, deviceScaleFactor: 4 });
  const page = await chat.newPage();
  await page.goto(DESK + '/');
  const cookies = await chat.cookies();
  const tmpVideo = path.join(DATA, 'footage-video-tmp'); fs.rmSync(tmpVideo, { recursive: true, force: true });
  const wide = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmpVideo, size: { width: 1280, height: 720 } } });
  await wide.addCookies(cookies); const wpage = await wide.newPage(); await wpage.goto(DESK + '/');
  const keeperCtx = await browser.newContext({ viewport: { width: 800, height: 900 }, deviceScaleFactor: 3 });
  await keeperCtx.addCookies(cookies); const kp = await keeperCtx.newPage();

  const api = async (p, body, headers = {}) => (await page.request.fetch(DESK + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, data: body ? JSON.stringify(body) : undefined })).json();
  const st0 = await api('/api/state'); const vid = st0.vid;
  console.log('visitor', vid, 'brain', st0.brain);
  console.log('record-next', (await fetch('http://127.0.0.1:8079/record-next', { method: 'POST', headers: { 'content-type': 'application/json', 'x-revisit-token': token }, body: JSON.stringify({ vid }) })).status);
  await api('/api/keeper', { fix: 'phone', on: false }); await api('/api/keeper', { fix: 'delivery', on: true }); await api('/api/keeper', { fix: 'confirm', on: true });

  const shots = [], keeper = {}; let n = 0, visitId = null, outDir = null;
  const pending = [];
  async function chatShot(part, who, text, how = 'end') {
    await page.waitForTimeout(400);
    const msgs = page.locator('#log .msg'); const last = msgs.last();
    if (how === 'image') await last.locator('img.shot').scrollIntoViewIfNeeded(); else await last.evaluate((e, how) => e.scrollIntoView({ block: e.offsetHeight > innerHeight - 20 ? 'start' : how }), how);
    await page.waitForFunction(() => [...document.images].every(i => i.complete)).catch(() => {});
    await page.waitForTimeout(300);
    const name = `chat-${String(++n).padStart(2, '0')}.png`;
    pending.push({ name, png: await page.screenshot({ type: 'png' }) });
    shots.push({ part, who, text, shot: name, at: new Date().toISOString() });
    console.log('chat shot', name, part, who, JSON.stringify(text).slice(0, 90));
  }
  const fromOf = async loc => (await loc.getAttribute('class')).match(/m-(\w+)/)[1];
  // the words of one message only: no sender name, no list of steps under it
  const words = async l => (await l.evaluate(e => { const c = e.cloneNode(true); c.querySelectorAll('.from,.evidence,img,.play').forEach(x => x.remove()); return c.innerText; })).trim();
  const lastMsg = async (want) => { const all = await page.locator('#log .msg').all(); for (let i = all.length - 1; i >= 0; i--) { const who = await fromOf(all[i]); if (!want || who === want) return { who: who === 'you' ? 'me' : who, text: await words(all[i]) }; } };
  async function waitMsg(pred, ms = 600000) {
    const t = Date.now();
    while (Date.now() - t < ms) {
      const all = await page.locator('#log .msg').all();
      for (let i = all.length - 1; i >= 0; i--) { const who = await fromOf(all[i]); const text = await all[i].innerText(); if (pred(who, text, i, all.length)) { if (i !== all.length - 1) await nap(0); return { who, text }; } }
      await nap(1000);
    }
    throw new Error('timed out waiting for a message');
  }
  const count = () => page.locator('#log .msg').count();

  // keeper: phone switch still broken
  await kp.goto(`${DESK}/shop/v/${vid}/keeper`);
  const sw = () => kp.locator('form.switch:has(input[name=fix][value=phone]) button');
  const box = async () => { const b = await sw().boundingBox(); const [sx, sy] = await kp.evaluate(() => [scrollX, scrollY]); return [Math.round(b.x + sx), Math.round(b.y + sy), Math.round(b.width), Math.round(b.height)]; };
  keeper.beforePng = await kp.screenshot({ type: 'png', fullPage: true }); keeper.box = await box();

  // sound on, as a visitor would press it (only shown when Deepgram answers)
  await page.waitForTimeout(2500);
  const voiceOn = await page.locator('#sound').isVisible();
  if (voiceOn) await page.click('#sound'); console.log('voice on the page:', voiceOn);
  const shotOf = async (loc, part, who, text, extra = {}) => { await loc.evaluate(e => e.scrollIntoView({ block: e.offsetHeight > innerHeight - 20 ? 'start' : 'end' })); await page.waitForTimeout(400);
    const name = `chat-${String(++n).padStart(2, '0')}.png`; pending.push({ name, png: await page.screenshot({ type: 'png' }) }); shots.push({ part, who, text, shot: name, at: new Date().toISOString(), ...extra }); console.log('chat shot', name, part); };
  const memoryMsgs = () => page.locator('#log .m-memory');

  // 1. send
  let c0 = await count();
  await page.click('#behind > summary'); await page.click('#go');   // this opens the conversation too
  await waitMsg((who, t, i) => who === 'you' && i >= c0 - 1);
  let m = await lastMsg('you'); await chatShot('send', 'me', m.text);
  await waitMsg((who, t, i) => (who === 'doris' || who === 'desk') && i >= c0);
  for (let i = 0; i < 20 && !visitId; i++) { visitId = (await api('/api/state')).visit?.id; if (!visitId) await nap(500); }
  outDir = path.join(DATA, 'footage', visitId); fs.mkdirSync(outDir, { recursive: true });
  m = await lastMsg(); await chatShot('send', m.who, m.text);

  // 2. wait for how the first go ends
  let s;
  for (;;) { s = await api('/api/state'); if (s.visit?.outcome && s.busy !== 'you') break; await nap(1500); }
  await nap(2500);
  const ended = s.visit.outcome;
  console.log('first go ended:', ended);
  if (ended === 'stuck') {
    const all = await page.locator('#log .msg').all();
    let idx = all.length - 1; for (; idx >= 0; idx--) if ((await all[idx].locator('img.shot').count()) && (await fromOf(all[idx])) === 'doris') break;
    const sm = all[idx]; const stext = await words(sm);
    await sm.evaluate(e => e.scrollIntoView({ block: 'start' })); await page.waitForTimeout(400);
    let name = `chat-${String(++n).padStart(2, '0')}.png`; pending.push({ name, png: await page.screenshot({ type: 'png' }) }); shots.push({ part: 'stuck', who: 'doris', text: stext, shot: name, at: new Date().toISOString() });
    await sm.locator('.shot img').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    name = `chat-${String(++n).padStart(2, '0')}.png`; pending.push({ name, png: await page.screenshot({ type: 'png' }) }); shots.push({ part: 'stuck', who: 'doris', text: stext, shot: name, note: 'her screenshot in view', at: new Date().toISOString() });

    // her memory: shown only if a real earlier record matched
    for (let i = 0; i < 20 && !(await memoryMsgs().count()); i++) await nap(1000);
    if (await memoryMsgs().count()) { const mm = memoryMsgs().last(); await shotOf(mm, 'memory', 'memory', await words(mm)); }
    else console.log('her memory did not recognise this problem (no message)');

    // 3. ask
    c0 = await count(); await page.click('#why');
    await waitMsg((who, t, i) => who === 'you' && i >= c0);
    { const all = await page.locator('#log .msg').all(); let yi = all.length - 1; while (yi >= 0 && (await fromOf(all[yi])) !== 'you') yi--;
      await all[yi].evaluate(e => e.scrollIntoView({ block: 'end' })); await page.waitForTimeout(400);
      const name = `chat-${String(++n).padStart(2, '0')}.png`; pending.push({ name, png: await page.screenshot({ type: 'png' }) }); shots.push({ part: 'ask', who: 'me', text: await words(all[yi]), shot: name, at: new Date().toISOString() });
      await waitMsg((who, t, i) => (who === 'doris' || who === 'desk') && i > yi); }
    m = await lastMsg(); await chatShot('ask', m.who, m.text);

    // 4. fix on the shopkeeper panel, then try again
    await sw().click(); await kp.waitForLoadState('domcontentloaded'); await kp.waitForTimeout(500);
    keeper.afterPng = await kp.screenshot({ type: 'png', fullPage: true }); keeper.fixedAt = new Date().toISOString();
    c0 = await count(); await page.click('#again');
    await waitMsg((who, t, i) => who === 'you' && i >= c0); m = await lastMsg('you'); await chatShot('again', 'me', m.text);
    const before = await memoryMsgs().count();
    for (let i = 0; i < 120 && (await memoryMsgs().count()) <= before; i++) await nap(1000);
    if ((await memoryMsgs().count()) > before) { const mm = memoryMsgs().last(); await shotOf(mm, 'memory-kept', 'memory', await words(mm)); }
    else console.log('no memory message after the rewind');
    for (;;) { s = await api('/api/state'); if (s.visit?.outcome && s.busy !== 'you') break; await nap(1500); }
    await nap(2500);
    m = await lastMsg('doris'); await chatShot(s.visit.outcome === 'done' ? 'happy' : 'end', m.who, m.text);
  } else {
    m = await lastMsg(); await chatShot('end', m.who, m.text);
  }

  // the audio of each line she said (the server only speaks lines it marked as hers)
  const all = (await api('/api/state?after=0')).messages.filter(x => x.from === 'doris' && x.speak);
  const voice = [];
  for (const [i, x] of all.entries()) {
    const r = await page.request.get(`${DESK}/api/voice/${x.n}.mp3`);
    if (r.ok()) { const name = `voice-${String(i + 1).padStart(2, '0')}.mp3`; pending.push({ name, png: await r.body() }); voice.push({ file: name, text: x.text, at: x.at }); }
    else voice.push({ file: null, text: x.text, error: r.status() });
  }
  console.log('voice files', voice.filter(x => x.file).length, 'of', all.length);
  // the report: wait for Box to have it
  let boxed = false; for (let i = 0; i < 90 && !boxed; i++) { boxed = (await api('/api/state?after=0')).messages.some(x => x.from === 'desk' && /saved in the shopkeeper's Box/.test(x.text)); if (!boxed) await nap(2000); }
  console.log('report saved in Box:', boxed);
  await wpage.waitForTimeout(1500);
  const videoPath = await wpage.video().path();
  await wide.close(); await chat.close(); await keeperCtx.close(); await browser.close();
  for (const p of pending) fs.writeFileSync(path.join(outDir, p.name), p.png);
  if (keeper.beforePng) fs.writeFileSync(path.join(outDir, 'keeper-before.png'), keeper.beforePng);
  if (keeper.afterPng) fs.writeFileSync(path.join(outDir, 'keeper-after.png'), keeper.afterPng);
  const vdir = path.join(DATA, 'footage-video'); fs.mkdirSync(vdir, { recursive: true }); fs.renameSync(videoPath, path.join(vdir, `${visitId}-chat-page.webm`)); fs.rmSync(tmpVideo, { recursive: true, force: true });
  const rp = path.join(DATA, 'reports', `${visitId}.pdf`);
  if (fs.existsSync(rp)) fs.copyFileSync(rp, path.join(outDir, 'report.pdf'));
  {   // a picture of the same report, made from the same log (Box's own preview can't be fetched through the connector)
    const b2 = await chromium.launch({ channel: 'chromium' }); const rpg = await b2.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
    await rpg.setContent(report.build(JSON.parse(fs.readFileSync(path.join(DATA, 'visits', visitId + '.json'), 'utf8')), path.join(DATA, 'shots', visitId)), { waitUntil: 'load' });
    await rpg.emulateMedia({ media: 'print' }); fs.writeFileSync(path.join(outDir, 'report.png'), await rpg.screenshot({ type: 'png', fullPage: true })); await b2.close();
  }
  fs.writeFileSync(path.join(outDir, 'chat.json'), JSON.stringify({ visitId, vid, firstGo: ended, chat: shots, voiceOn, voice, boxed, report: fs.existsSync(rp) ? 'report.pdf' : null, keeper: { before: 'keeper-before.png', after: keeper.afterPng ? 'keeper-after.png' : null, box: keeper.box, fixedAt: keeper.fixedAt || null } }, null, 1));
  console.log('RESULT recorded', visitId, 'first go', ended, 'final', s.visit.outcome, 'chat shots', shots.length);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
