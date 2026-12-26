// Plays the person in the five-step demo, through the real front desk, and keeps the raw record.
//   1. send Doris the shop link   2. she gets stuck and says why, with a screenshot
//   3. ask her a question         4. fix the shop and say "try again"   5. she rewinds and gets through
// Usage (on the front desk): node desk/test-demo.js [fixes to switch on before "try again", default: phone,delivery,confirm]
'use strict';
const fs = require('fs'), path = require('path');
const DESK = process.env.DESK || 'http://127.0.0.1:8080';
const FIX = (process.argv[2] || 'phone,delivery,confirm').split(',');
const QUESTION = process.argv[3] || 'What exactly happened when you pressed the button? What did you see on the page?';
let jar = '';
async function api(p, body) {
  const r = await fetch(DESK + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie: jar }, body: body && JSON.stringify(body) });
  const sc = r.headers.get('set-cookie'); if (sc) jar = sc.split(';')[0];
  return r.json();
}
let after = 0; const log = [];
async function waitFor(pred, ms = 900000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const s = await api('/api/state?after=' + after);
    for (const m of s.messages) { after = m.n; log.push(m); console.log(`[${m.at.slice(11, 19)}] ${m.from.toUpperCase()}: ${m.text}${m.shot ? `  [screenshot ${m.shot}]` : ''}`); const hit = pred(m, s); if (hit) return { m, s }; }
    await new Promise(ok => setTimeout(ok, 1500));
  }
  throw new Error('timed out waiting');
}
const isEnd = m => m.outcome || /used all \d+ steps|couldn't|could not|brain didn't|Something broke|refused|did not come back/.test(m.text);

(async () => {
  const t0 = Date.now(); const result = { started: new Date().toISOString(), fixes: FIX, phases: {} };
  const s0 = await api('/api/state'); result.brain = s0.brain; result.vid = s0.vid;
  console.log(`== demo with ${s0.brain}`);
  await api('/api/chat', { text: `Hi Doris, please try my shop: ${DESK}${s0.shopUrl}` });
  const first = await waitFor(isEnd);
  result.phases.first = { outcome: first.m.outcome || 'other', text: first.m.text, shot: first.m.shot, evidence: first.m.evidence, ms: Date.now() - t0 };
  if (first.m.outcome !== 'stuck') { result.verdict = `she did not get stuck the first time (${first.m.outcome || first.m.text})`; return finish(result); }
  for (let i = 0; i < 120 && (await api('/api/state')).busy; i++) await new Promise(ok => setTimeout(ok, 1000));   // ask once her go has really ended (her memory may still be looking)
  await api('/api/chat', { text: QUESTION });
  const ans = await waitFor(m => m.from === 'doris' || m.from === 'standin' || (m.from === 'desk' && /couldn't answer/.test(m.text)));
  result.phases.answer = { question: QUESTION, from: ans.m.from, text: ans.m.text };
  for (const f of FIX) await api('/api/keeper', { fix: f, on: true });
  const t1 = Date.now();
  await api('/api/chat', { text: 'I have fixed it. Try again please!' });
  const rew = await waitFor(m => m.from === 'desk' && /^Rewound in|did not come back|refused|could not reopen|cannot rewind/.test(m.text));
  result.phases.rewind = { text: rew.m.text };
  if (!/^Rewound in/.test(rew.m.text)) { result.verdict = 'NO REWIND: ' + rew.m.text; return finish(result); }
  const second = await waitFor(isEnd);
  result.phases.second = { outcome: second.m.outcome || 'other', text: second.m.text, shot: second.m.shot, ms: Date.now() - t1 };
  const st = await api('/api/state'); result.visit = st.visit;
  result.verdict = second.m.outcome === 'done' ? 'PASS: stuck, explained, answered, rewound and got through' : `NOT THROUGH: second go ended ${second.m.outcome || second.m.text}`;
  finish(result);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
function finish(result) {
  result.ms = Date.now() - Date.parse(result.started); result.messages = log;
  const dir = path.join(__dirname, '..', 'data', 'demo-runs'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, result.started.replace(/[:.]/g, '-') + '.json'); fs.writeFileSync(f, JSON.stringify(result, null, 1));
  console.log(`VERDICT ${result.verdict}  (${(result.ms / 1000).toFixed(0)}s, saved ${f})`);
  process.exit(/^PASS/.test(result.verdict) ? 0 : 1);
}
