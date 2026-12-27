// Presses "Test the jumper shop for me" on the test copy's page in a real browser, waits for her report and the
// Box line, and takes pictures of the knot. Usage (on the front desk): node desk/test-tester-page.js [port]
'use strict';
const { chromium } = require('playwright');
const PORT = process.argv[2] || 8098;
let fails = 0; const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ channel: 'chromium' }); const p = await b.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('#behind'); await p.click('#behind > summary');
  check(await p.isVisible('#testdemo'), 'the one-press test button is on the page');
  await p.click('#testdemo'); const t0 = Date.now();
  await p.waitForFunction(() => /report \(PDF, with pictures\)|could not be made|Box said no/.test(document.getElementById('log').innerText), null, { timeout: 420000 });
  const text = await p.$eval('#log', e => e.innerText);
  const knots = await p.$$eval('.m-knot', l => l.map(e => e.innerText));
  console.log('knot lines:', knots.length, '| first:', knots[0], '| a rewind:', knots.find(k => /Unravelled/.test(k)));
  check(knots.some(k => /tied a knot/.test(k)), 'the save shows as a knot');
  check(knots.filter(k => /Try:/.test(k)).length >= 8, 'each try shows as a strand');
  check(knots.filter(k => /Unravelled/.test(k)).length >= 7, 'each rewind shows unravelling back');
  check(/problems?, worst first/.test(text), 'her report is in the chat');
  check(/saved in the shopkeeper's Box/.test(text), 'the report went to Box');
  check(!/sprite\.internal|\/v\/[a-f0-9]{16}/.test(text), 'no private address or visitor key in the chat');
  check(await p.waitForSelector('[data-at=list] .bug', { timeout: 30000 }).then(() => true, () => false), 'her list opens by itself, bug by bug');
  check(await p.$$eval('#list-0 img', l => l.length > 0 && l.every(i => i.complete && i.naturalWidth > 0)), 'the first bug has its picture');
  await p.screenshot({ path: '/home/sprite/doris/data-test/report-page.png' });
  await p.click('#talk');   // the whole conversation, knots and all
  await p.locator('.m-knot').first().scrollIntoViewIfNeeded(); await p.screenshot({ path: '/home/sprite/doris/data-test/knot.png' });
  await p.locator('.m-doris').last().scrollIntoViewIfNeeded(); await p.screenshot({ path: '/home/sprite/doris/data-test/report-chat.png' });
  console.log('took', Math.round((Date.now() - t0) / 1000), 's'); console.log('--- last lines ---\n' + text.split('\n').slice(-16).join('\n'));
  await b.close(); console.log(fails ? `RESULT page FAIL (${fails})` : 'RESULT page PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
