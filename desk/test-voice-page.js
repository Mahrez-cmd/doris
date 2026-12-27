// Tests the voice on the chat page of a test copy of the front desk (with the real Deepgram connector):
// the sound button appears, Doris's own line plays, a line that is not hers and another visitor's line cannot be played.
// Usage: start a test copy with DORIS_DATA=/tmp/vt PORT=8095 ..., then: node desk/test-voice-page.js
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const DESK = 'http://127.0.0.1:8095', DATA = process.env.DORIS_DATA || '/tmp/vt';
let fails = 0; const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
(async () => {
  const vid = 'aaaa0000bbbb1111';
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'visits', '202612261139-c708.json'), 'utf8'));
  fs.mkdirSync(path.join(DATA, 'visitors'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'visitors', vid + '.json'), JSON.stringify({ vid, created: new Date().toISOString(), visits: [], messages: [
    { n: 1, at: new Date().toISOString(), from: 'you', text: 'Please read this out: hello world' },
    { n: 2, at: new Date().toISOString(), from: 'doris', text: real.steps[0].say, speak: true },
    { n: 3, at: new Date().toISOString(), from: 'doris', text: 'An answer to a question, not to be spoken.' } ] }));
  const b = await chromium.launch({ channel: 'chromium' });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addCookies([{ name: 'desk_vid', value: vid, url: DESK }]);
  const p = await ctx.newPage(); const audio = [];
  p.on('response', r => { if (r.url().includes('/api/voice/')) audio.push([r.url().split('/').pop(), r.status(), r.headers()['content-type']]); });
  await p.goto(DESK + '/'); await p.waitForTimeout(2500);
  check(await p.locator('#sound').isVisible(), 'the sound button is shown while Deepgram answers');
  check(audio.length === 0, 'nothing is played before the visitor presses anything');
  check(await p.locator('.play').count() === 1, 'only the line marked as Doris\'s own has a play button');
  await p.click('#talk'); await p.locator('.play').first().click(); await p.waitForTimeout(6000);
  check(audio.some(([u, s, t]) => u === '2.mp3' && s === 200 && /audio\/mpeg/.test(t)), `her line plays (${JSON.stringify(audio)})`);
  const r1 = await p.request.get(DESK + '/api/voice/1.mp3'), r3 = await p.request.get(DESK + '/api/voice/3.mp3');
  check(r1.status() === 404 && r3.status() === 404, 'the visitor\'s own text and an unmarked line cannot be spoken');
  const other = await b.newContext(); const o = await other.newPage(); await o.goto(DESK + '/');
  check((await o.request.get(DESK + '/api/voice/2.mp3')).status() === 404, 'another visitor cannot play this visitor\'s line');
  await p.screenshot({ path: '/tmp/vt-page.png' }); await b.close();
  console.log(fails ? `RESULT voice-page FAIL (${fails})` : 'RESULT voice-page PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
