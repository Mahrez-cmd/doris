// The crowd test: many visitors at once, each proving their own copy of Snip & Style with the code, then all
// sending the link at the same moment. Run against a separate test server (its own counts) with the stand-in
// computer (desk/test-fake-hands.js), so only the limits and the queue are tested here, never her findings.
// Usage: node desk/test-crowd.js PORT DATADIR PHASE   (PHASE: limit | queue | start)
'use strict';
const fs = require('fs'), path = require('path');
const [PORT, DATA, PHASE] = [process.argv[2], process.argv[3], process.argv[4] || 'limit'];
const BASE = `http://localhost:${PORT}`, PUBLIC = process.env.PUBLIC_BASE || 'https://doris-front-desk-calqa.sprites.app';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
class Visitor {
  constructor() { this.cookie = ''; }
  async req(p, opts = {}) { const r = await fetch(BASE + p, { ...opts, redirect: 'manual', headers: { ...(opts.headers || {}), cookie: this.cookie } }); const c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0]; return r; }
  async state() { return (await this.req('/api/state')).json(); }
  async chat(text) { return this.req('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); }
  async texts() { return (await this.state()).messages.map(m => m.text); }
}
const keys = [];
async function prove(v) {
  const st = await v.state(); keys.push(new URL(st.sampleSite.url).pathname.split('/')[2]);
  v.link = PUBLIC + new URL(st.sampleSite.url).pathname;
  await v.chat(`Please test ${v.link}`);
  for (let i = 0; i < 40 && !v.code; i++) { await nap(1000); v.code = (await v.state()).messages.find(m => m.proof)?.proof?.code; }
  if (!v.code) throw new Error('no code given');
  await v.req(st.sampleSite.owner, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'verify=' + encodeURIComponent(v.code) });
}
const has = (ts, re) => ts.some(t => re.test(t));
(async () => {
  const N = PHASE === 'start' ? 3 : 20;
  const vs = Array.from({ length: N }, () => new Visitor());
  await Promise.all(vs.map(v => v.state()));
  await Promise.all(vs.map(prove));
  console.log(`${N} visitors, each with their own site and code`);
  if (PHASE === 'start') {
    await Promise.all(vs.map(v => v.chat(`Done, the code is on my site: ${v.link}`)));
    for (let i = 0; i < 120; i++) { const all = await Promise.all(vs.map(v => v.texts().catch(() => []))); if (all.some(ts => has(ts, /^Testing /))) break; await nap(250); }   // whichever starts first
    // as the first test runs, the day's limit is used up elsewhere: the queued ones must not start
    const f = path.join(DATA, 'days.json'), d = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; d[`tests ${new Date().toISOString().slice(0, 10)}`] = 8; fs.writeFileSync(f, JSON.stringify(d));
    console.log('the day\'s count was set to the limit while the first test ran');
  } else await Promise.all(vs.map(v => v.chat(`Done, the code is on my site: ${v.link}`)));   // all at the same moment
  // wait until nothing is running or queued
  for (let i = 0; i < 240; i++) { await nap(1000); const s = await vs[0].state(); if (!s.busy && i > 3) { const all = await Promise.all(vs.map(v => v.state())); if (all.every(x => !x.busy && !x.queue)) break; } }
  const all = await Promise.all(vs.map(v => v.texts()));
  const started = all.filter(ts => has(ts, /^Testing /)).length, finished = all.filter(ts => has(ts, /worst first|no problems I could show/)).length;
  const limit = all.filter(ts => has(ts, /all the site tests she can do today/) && !has(ts, /^Testing /)).length;
  const full = all.filter(ts => has(ts, /queue is full/)).length, notStarted = all.filter(ts => has(ts, /didn't start your test/)).length;
  const counted = JSON.parse(fs.readFileSync(path.join(DATA, 'days.json'), 'utf8'))[`tests ${new Date().toISOString().slice(0, 10)}`];
  console.log(`started ${started}, finished ${finished}, told the day's limit was reached ${limit}, told the queue was full ${full}, not started when their turn came ${notStarted}, counted ${counted}`);
  const ok = PHASE === 'limit' ? started === 8 && finished === 8 && limit === 12 && counted === 8
    : PHASE === 'queue' ? started === 6 && finished === 6 && full === 14 && counted === 6
    : started === 1 && notStarted === 2 && counted === 9;
  fs.writeFileSync(path.join(DATA, 'crowd-keys.txt'), keys.join('\n'));   // the sample sites made here, to tidy away afterwards
  console.log(`RESULT crowd-${PHASE}`, ok ? 'PASS' : 'FAIL');
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
