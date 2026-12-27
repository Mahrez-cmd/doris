// Checks that her long messages (the list of problems and the second check's answer) are kept whole by the
// server and shown whole on the page, at computer and phone size. Uses the latest visitor of a data folder.
// Usage (on the front desk): node desk/test-long-list.js PORT DATADIR OUTDIR
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [PORT, DATA, OUT] = [process.argv[2] || 8098, process.argv[3], process.argv[4]];
fs.mkdirSync(OUT, { recursive: true });
const norm = s => s.replace(/\s+/g, ' ').trim();
(async () => {
  const dir = path.join(DATA, 'visitors');
  const vid = fs.readdirSync(dir).map(f => [f, fs.statSync(path.join(dir, f)).mtimeMs]).sort((a, b) => b[1] - a[1])[0][0].replace('.json', '');
  const b = await chromium.launch({ channel: 'chromium' }); let fails = 0;
  for (const [name, vp] of [['computer', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 }]]) {
    const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, deviceScaleFactor: vp.deviceScaleFactor || 1 });
    await ctx.addCookies([{ name: 'desk_vid', value: vid, domain: 'localhost', path: '/' }]);
    const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('#talk'); await p.click('#talk'); await p.waitForSelector('#log .msg'); await p.waitForTimeout(1500);
    const st = await p.evaluate(() => fetch('/api/state').then(r => r.json()));
    const lists = st.messages.filter(m => m.from === 'doris' && /worst first|I checked again/.test(m.text));
    if (!lists.length) { console.log('FAIL no list found'); fails++; }
    for (const m of lists) {
      const kind = /worst first/.test(m.text) ? 'list' : 'recheck';
      const r = await p.evaluate(start => { const e = [...document.querySelectorAll('#log .msg')].find(x => x.innerText.replace(/\s+/g, ' ').includes(start)); if (!e) return null;
        e.scrollIntoView({ block: 'end' }); const b = e.getBoundingClientRect();
        return { text: e.innerText, clippedV: e.scrollHeight > e.clientHeight + 1, clippedH: e.scrollWidth > e.clientWidth + 1, right: b.right, vw: innerWidth }; }, norm(m.text).slice(0, 60));
      const end = norm(m.text).slice(-60);
      const ok = r && norm(r.text).includes(end) && !r.clippedV && !r.clippedH && r.right <= r.vw + 1;
      const f = `${name}-${kind}-end.jpg`; await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, f), type: 'jpeg', quality: 90 });
      console.log(ok ? 'PASS' : 'FAIL', name, kind, `${m.text.length} characters kept by the server; ends "${end.slice(-40)}"`, r ? '' : '(not on the page)');
      if (!ok) fails++;
    }
    await ctx.close();
  }
  await b.close(); console.log('RESULT long-list', fails ? 'FAIL' : 'PASS');
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
