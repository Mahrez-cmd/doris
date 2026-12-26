// Makes the report for one real, finished visit from its log, saves it in Box, then asks Box for its own
// picture of the report's first page (what you see when you open it in Box).
// Usage (on the front desk): node desk/test-report.js VISIT_ID [OUT_DIR]
'use strict';
const fs = require('fs'), path = require('path');
const report = require('./report'), box = require('./box');
const DATA = process.env.DORIS_DATA || path.join(__dirname, '..', 'data');
const [id, out = '/tmp/report-test'] = process.argv.slice(2);
const nap = ms => new Promise(ok => setTimeout(ok, ms));
(async () => {
  const v = JSON.parse(fs.readFileSync(path.join(DATA, 'visits', id + '.json'), 'utf8'));
  fs.mkdirSync(out, { recursive: true });
  const html = report.build(v, path.join(DATA, 'shots', id));
  // nothing the visitor typed: no question, and none of the chat, may be in the report
  const typed = v.calls.filter(c => c.question).map(c => c.question);
  const vis = JSON.parse(fs.readFileSync(path.join(DATA, 'visitors', v.vid + '.json'), 'utf8'));
  const mine = (vis.messages || []).filter(m => m.from === 'you').map(m => m.text);
  const leaked = [...typed, ...mine].filter(t => t && t.length > 8 && html.includes(t));
  console.log('visitor text in report:', leaked.length ? 'FOUND ' + JSON.stringify(leaked) : 'none', `(checked ${typed.length + mine.length} pieces)`);
  console.log('visitor key in report:', html.includes(v.vid) ? 'FOUND' : 'none');
  const t0 = Date.now(); const pdf = await report.pdf(html); console.log('pdf', pdf.length, 'bytes in', Date.now() - t0, 'ms');
  fs.writeFileSync(path.join(out, 'report.pdf'), pdf); fs.writeFileSync(path.join(out, 'report.html'), html);
  const r = await box.saveVisit(v, path.join(DATA, 'shots', id), pdf);
  console.log('box', JSON.stringify(r));
  if (!r.ok) process.exit(1);
  const base = await box.connected();
  const viaGateway = u => { const x = new URL(u); return base.replace(/\/$/, '') + x.pathname.replace(/^\/api/, '') + x.search; };
  const viaGatewayRaw = u => { const x = new URL(u); return base.replace(/\/$/, '') + x.pathname + x.search; };
  const f = await box.call(base, 'GET', `/2.0/files/${r.reportId}?fields=representations`, null);
  const reps = f.j?.representations?.entries || [];
  const png = reps.filter(e => e.representation === 'png').sort((a, b) => parseInt(b.properties.dimensions) - parseInt(a.properties.dimensions))[0];
  console.log('png renderings offered:', reps.filter(e => e.representation === 'png').map(e => e.properties.dimensions).join(', '), '| using', png?.properties?.dimensions);
  for (let i = 0; png && i < 20; i++) {
    const info = await box.call(base, 'GET', new URL(png.info.url).pathname.replace(/^\/api/, ''), null);
    const st = info.j?.status?.state; console.log('rendering state', info.status, st);
    if (st === 'success' || st === 'viewable') {
      const tpl = (info.j.content || png.content).url_template.replace('{+asset_path}', png.properties.paged === 'true' ? '1.png' : '');
      console.log('picture lives on', new URL(tpl).host);
      for (const u of [viaGateway(tpl), viaGatewayRaw(tpl)]) {
        const g = await fetch(u, { signal: AbortSignal.timeout(60000) });
        console.log('through the connector:', g.status, g.headers.get('content-type'));
        if (g.ok && /image/.test(g.headers.get('content-type') || '')) { fs.writeFileSync(path.join(out, 'box-page-1.png'), Buffer.from(await g.arrayBuffer())); console.log('RESULT saved Box picture'); process.exit(0); }
      }
      break;
    }
    if (st === 'none' || st === 'pending') await nap(3000); else break;
  }
  console.log('RESULT no Box picture');
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
