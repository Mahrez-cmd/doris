// Tests Doris's memory with the real Pinecone connector. Loads the complaints she really made in earlier visits
// (from the visit records, Gemini runs only: never the stand-in, never anything a visitor typed), then checks
// that a close match is found on the same page, that a different problem is not counted, and that a note can be
// read back. Prints the scores so the match threshold can be set from real data.
// Usage (on the front desk): node desk/test-memory.js [--load]
'use strict';
const fs = require('fs'), path = require('path');
const memory = require('./memory');
const DATA = path.join(__dirname, '..', 'data');
const pageOf = a => String(a || '').replace(/^\/v\/[\w-]+/, '').replace(/[?#].*$/, '') || '/';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
let fails = 0; const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
function realComplaints() {
  const out = [];
  for (const f of fs.readdirSync(path.join(DATA, 'visits'))) {
    const v = JSON.parse(fs.readFileSync(path.join(DATA, 'visits', f), 'utf8'));
    if (!v.calls?.some(c => c.by === 'gemini')) continue;                       // Doris's own runs only
    const gos = [...(v.earlier || []).map(e => ({ complaint: e.complaint, outcome: e.outcome, steps: e.steps, address: e.lastAddress })), { complaint: v.complaint, outcome: v.outcome, steps: v.steps, address: v.lastLook?.address }];
    gos.forEach((g, i) => { if (g.outcome === 'stuck' && g.complaint) out.push({ id: `${v.id}#${i + 1}`, visit: v.id, text: g.complaint, page: pageOf(g.address || g.steps?.at(-1)?.address), at: g.steps?.at(-1)?.at || v.started }); });
  }
  return out;
}
(async () => {
  check(!!(await memory.connected()), 'Pinecone connector answers from this Sprite');
  const all = realComplaints();
  const byPage = {}; for (const c of all) byPage[c.page] = (byPage[c.page] || 0) + 1;
  console.log(`real complaints in the records: ${all.length}`, JSON.stringify(byPage));
  if (process.argv.includes('--load')) {
    for (const c of all) { const r = await memory.remember(c); if (!r.ok) { console.log('save failed:', r.reason); process.exit(1); } }
    console.log('saved', all.length, '(waiting for Pinecone to index them)'); await nap(15000);
  }
  // 1. the film run's own complaint, as if new: earlier complaints on the same page should be found
  const film = all.find(c => c.visit === '202612261139-c708');
  const r1 = await memory.recall(film.text, film.page, film.visit);
  console.log('same problem, other visits:', JSON.stringify(r1));
  const truth = all.filter(c => c.page === film.page && c.visit !== film.visit).length;
  check(r1.ok && r1.count > 0, `a close earlier match is found on ${film.page}`);
  check(r1.ok && r1.count <= truth, `the count (${r1.count}) is never more than the real earlier complaints on that page (${truth})`);
  // 2. a different problem on another page is not counted as this one
  const other = all.find(c => c.page !== film.page);
  if (other) { const r2 = await memory.recall(film.text, other.page, film.visit); console.log(`same words, page ${other.page}:`, JSON.stringify(r2)); check(r2.ok, 'search on another page works'); }
  const r3 = await memory.recall('The page kept showing Placing your order... and never confirmed the purchase.', film.page, film.visit);
  console.log('a different problem on the details page:', JSON.stringify(r3));
  check(r3.ok && r3.count < r1.count, 'a different problem matches fewer (or none)');
  // 3. a saved note can be read back by its id (what the rewind check uses)
  const h = await memory.has(film.id); console.log('read back:', JSON.stringify(h));
  check(h.ok && h.found, 'a saved note is read back by its id');
  console.log(fails ? `RESULT memory FAIL (${fails})` : 'RESULT memory PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
