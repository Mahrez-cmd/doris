// Builds footage/ for the film from one real demo run: run.json, the screenshots, and the log.
// Usage: node tools/make-footage.js <demo-run.json> <visit.json> <shots dir> <log.txt> <out dir>
// Doris's words are taken from the model's raw replies, word for word. Nothing is fixed or shortened.
// Private values (the visitor's key, connector addresses) are replaced before anything is written.
'use strict';
const fs = require('fs'), path = require('path');
const [demoF, visitF, shotsDir, logF, out] = process.argv.slice(2);
const demo = JSON.parse(fs.readFileSync(demoF, 'utf8')), v = JSON.parse(fs.readFileSync(visitF, 'utf8'));
const vid = v.vid;
const scrub = t => String(t).split(vid).join('VISITOR')
  .replace(/http:\/\/sprite\.internal\/v1\/gateway\/[\w/-]+/g, 'CONNECTOR')
  .replace(/https?:\/\/[\w.-]*sprites\.app[^\s"]*/g, 'SPRITE-URL')
  .replace(/https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/g, '');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'shots'), { recursive: true });

// Each model reply belongs to the decision made just before a step (or to the final done/stuck).
const replies = v.calls.filter(c => c.by === 'gemini' && c.prompt).map(c => { try { return JSON.parse(c.reply); } catch { return null; } });
const qa = v.calls.filter(c => c.question);
const firstGo = (v.earlier || [])[0];
const decisions = [];   // in order: first go up to the rewind, then the second go
const kept = v.steps.slice(0, firstGo ? firstGo.steps[0].n - 1 : v.steps.length);
const tagged = [...kept.map(s => ({ s, go: 1 })), ...(firstGo ? firstGo.steps.map(s => ({ s, go: 1 })) : []), ...(firstGo ? v.steps.slice(kept.length).map(s => ({ s, go: 2 })) : [])];
let ri = 0, mismatches = 0;
const steps = [];
const shotsUsed = new Set();
function pushStep(go, base, reply) {
  const e = { n: steps.length + 1, go, ...base };
  if (reply && typeof reply.say === 'string' && reply.say !== '') e.says = reply.say;   // her exact words; left out when she wrote nothing
  if (reply && reply.complaint) e.complaint = reply.complaint;
  if (reply && reply.noticed) e.noticed = reply.noticed;
  if (reply && reply.evidence) e.proof = reply.evidence;
  steps.push(e);
}
for (const { s, go } of tagged) {
  const reply = replies[ri++];
  if (reply && (reply.say || '') !== (s.say || '')) mismatches++;
  if (s.shot) shotsUsed.add(s.shot);
  pushStep(go, { action: s.action.kind, on: s.label || null, typed: s.action.kind === 'type' ? s.action.text : undefined, chose: s.action.kind === 'select' ? s.action.text : undefined,
    page: scrub(s.address).replace(/^\/v\/VISITOR/, '') || '/', result: s.error ? 'failed' : s.navigated ? 'new page' : s.changed ? 'page changed' : 'nothing changed', shot: s.shot ? `shots/${go}-${s.shot}` : null, at: s.at }, reply);
  // the stuck decision ends the first go
  if (firstGo && go === 1 && s === firstGo.steps.at(-1)) { const r = replies[ri++]; pushStep(1, { action: 'stuck', shot: firstGo.finalShot ? `shots/1-${firstGo.finalShot}` : null }, r); if (firstGo.finalShot) shotsUsed.add(firstGo.finalShot); }
}
const last = replies[ri++]; pushStep(firstGo ? 2 : 1, { action: v.outcome, shot: v.finalShot ? `shots/${firstGo ? 2 : 1}-${v.finalShot}` : null }, last);
if (v.finalShot) shotsUsed.add(v.finalShot);

// copy pictures; the go number is in the name so nothing from the first go is overwritten
for (const st of steps) if (st.shot) { const src = path.join(shotsDir, st.shot.replace(/^shots\/\d-/, '')); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(out, st.shot)); else st.shot = null; }

const rw = v.rewinds.at(-1);
const run = {
  what: 'One real run of the five-step Doris demo, recorded for the film',
  recorded: demo.started, brain: demo.brain,
  steps,
  question: qa[0] ? { asked: qa[0].question, answer: qa[0].reply } : null,
  rewind: rw && {
    seconds: Math.round(rw.ms / 100) / 10,
    measured: 'from when the front desk asked for the rewind until she was back on her page with her details filled in again and checked',
    to: rw.to, new_boot: rw.bootAfter !== rw.bootBefore, same_page: rw.samePage, details_back: rw.valuesBack, replayed: rw.replayed,
  },
  saves: v.saves.map(s => ({ before_step: s.beforeStep, on: s.label, seconds: Math.round(s.ms / 100) / 10 })),
  outcome: v.outcome, proof: v.proof || null,
  chat: demo.messages.map(m => ({ at: m.at, from: m.from, text: scrub(m.text), shot: m.shot ? path.basename(m.shot) : undefined })),
  check: { replies: replies.length, says_differ_from_record: mismatches },
};
fs.writeFileSync(path.join(out, 'run.json'), scrub(JSON.stringify(run, null, 1)) + '\n');
fs.writeFileSync(path.join(out, 'log.txt'), scrub(fs.readFileSync(logF, 'utf8')));
console.log(`steps ${steps.length}, with words ${steps.filter(s => s.says).length}, shots ${fs.readdirSync(path.join(out, 'shots')).length}, rewind ${run.rewind?.seconds}s, replies ${replies.length}, mismatches ${mismatches}`);
