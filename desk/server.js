// The front desk. Runs on the Sprite doris-front-desk and is never rewound.
// Port 8080 (service "http"): the chat page, its API and the person's view of their own shop (/shop/v/KEY/).
// Port 8081 (service "shop"): the same shop as Doris's browser sees it, reachable only by her computer (a service grant).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { createShop, FIXES } = require('../shop/shop');
const { createBooking } = require('../site/booking');
const testerDesk = require('./tester-desk');
const morningDesk = require('./morning');
const knockMod = require('./knock');
const brain = require('./brain');
const ownWords = require('./own-words');
const box = require('./box');
const report = require('./report');
const voiceMod = require('./voice');
const memory = require('./memory');
const { doris } = require('./doris');

const DATA = process.env.DORIS_DATA || path.join(__dirname, '..', 'data');
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const SHOP_INTERNAL = process.env.DORIS_SHOP || 'http://shop--doris-front-desk.sprite.internal';
const LIMITS = { stepsPerVisit: Number(process.env.DORIS_STEPS || 30), stepsPerRetry: 20, visitsPerDay: Number(process.env.DORIS_DAILY || 40), voicePerDay: Number(process.env.DORIS_VOICE_DAILY || 200), voicePerVisitor: 40, questionsPerVisitor: 10, questionsPerDay: Number(process.env.DORIS_QUESTIONS || 150) };
for (const d of ['visitors', 'visits', 'shots', 'footage']) fs.mkdirSync(path.join(DATA, d), { recursive: true });
const shop = createShop({ dataDir: DATA });
const booking = createBooking({ dataDir: process.env.DORIS_SITES_DATA || DATA });   // the test copy shares the live sample sites, which are public at /s/<site>
const siteKey = vid => { const v = visitor(vid); if (!v.siteKey) { v.siteKey = crypto.randomBytes(5).toString('hex'); saveVisitor(v); } if (!booking.exists(v.siteKey)) booking.store(v.siteKey, booking.load(v.siteKey)); return v.siteKey; };
const voice = voiceMod.create(DATA);
const REVISIT_TOKEN_FILE = path.join(DATA, 'revisit-token');
if (!fs.existsSync(REVISIT_TOKEN_FILE)) fs.writeFileSync(REVISIT_TOKEN_FILE, crypto.randomBytes(24).toString('hex'), { mode: 0o600 });
const REVISIT_TOKEN = fs.readFileSync(REVISIT_TOKEN_FILE, 'utf8').trim();

// Error texts shown on the page never carry an address.
const plain = e => String(e?.message || e).replace(/https?:\/\/\S+/g, '(address hidden)').replace(/[\w-]+--[\w-]+\.sprite\.internal\S*/g, '(address hidden)').slice(0, 200);

// ---------- small stores ----------
const jread = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const jwrite = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 1)); fs.renameSync(f + '.tmp', f); };
const visitors = new Map();
function visitor(vid) {
  if (!visitors.has(vid)) visitors.set(vid, jread(path.join(DATA, 'visitors', vid + '.json'), { vid, created: new Date().toISOString(), messages: [], visits: [] }));
  return visitors.get(vid);
}
const saveVisitor = v => jwrite(path.join(DATA, 'visitors', v.vid + '.json'), v);
function say(vid, from, text, extra = {}) {
  const v = visitor(vid); const m = { n: (v.messages.at(-1)?.n || 0) + 1, at: new Date().toISOString(), from, text: String(text).slice(0, from === 'you' ? 500 : 20000), ...extra };   // visitors: 500; her own lists (30 problems is about 7,000)
  v.messages.push(m); v.messages = v.messages.slice(-300); saveVisitor(v); return m;
}
const visitFile = id => path.join(DATA, 'visits', id + '.json');
const loadVisit = id => jread(visitFile(id), null);
const storeVisit = v => jwrite(visitFile(v.id), v);
const today = () => new Date().toISOString().slice(0, 10);
function countToday(add = 0) { const f = path.join(DATA, 'days.json'), d = jread(f, {}); d[today()] = (d[today()] || 0) + add; if (add) jwrite(f, d); return d[today()]; }

// ---------- Doris's computer ----------
// Only the front desk may call her hands: it sends the key kept in hands-key (outside the code and the data folders).
const HANDS_KEY_FILE = process.env.DORIS_HANDS_KEY_FILE || path.join(__dirname, '..', 'hands-key');
const handsKey = () => { try { return fs.readFileSync(HANDS_KEY_FILE, 'utf8').trim(); } catch { return ''; } };
async function hands(route, body, timeout = 120000) {
  const k = handsKey();
  const r = await fetch(HANDS + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(k ? { 'x-doris-key': k } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  const j = await r.json().catch(() => ({ ok: false, error: `the computer answered ${r.status}` }));
  return j;
}
async function shot(visit) {
  const r = await hands('/shot', {}).catch(e => ({ ok: false, error: e.message }));
  if (!r.ok) return null;
  const n = visit.shotCount = (visit.shotCount || 0) + 1;
  const dir = path.join(DATA, 'shots', visit.id); fs.mkdirSync(dir, { recursive: true });
  const name = `${String(n).padStart(3, '0')}.jpg`; fs.writeFileSync(path.join(dir, name), Buffer.from(r.jpeg, 'base64'));
  return { name, jpeg: r.jpeg };
}

// ---------- recordings for the film (only when a visit is started in record mode) ----------
function keepPng(visit, label, b64) {
  if (!visit.record || !b64) return null;
  const dir = path.join(DATA, 'footage', visit.id); fs.mkdirSync(dir, { recursive: true });
  const n = visit.recN = (visit.recN || 0) + 1;
  const name = `${String(n).padStart(3, '0')}-${label}.png`; fs.writeFileSync(path.join(dir, name), Buffer.from(b64, 'base64')); return name;
}
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => (['png', 'jpeg', 'before', 'after'].includes(k) && typeof v === 'string' && v.length > 200) ? `<${v.length} chars of picture>` : k === 'elements' ? `<${v.length} elements>` : v));

// ---------- one visit at a time ----------
let busy = null; const queue = [];
const QUEUE_MAX = Number(process.env.DORIS_QUEUE || 10);   // a crowd can't build an endless queue
// the running job and the queue are kept on disk, so a restart can say what happened and pick them up again
const JOB_FILE = path.join(DATA, 'current-job.json'), QUEUE_FILE = path.join(DATA, 'queue.json'), ROUNDS_FILE = path.join(DATA, 'rounds.json');
const interrupted = jread(JOB_FILE, null), waiting = jread(QUEUE_FILE, []), roundsLeft = jread(ROUNDS_FILE, []);   // from before this start
const noteQueue = () => jwrite(QUEUE_FILE, queue);
// Morning visits wait in a line of their own: whoever is on the page goes first, and no morning visit is refused
// because the queue is full. They have their own limits (desk/morning.js), so they never use up a test or a visit.
const rounds = []; const noteRounds = () => jwrite(ROUNDS_FILE, rounds);
function addRound(job) { rounds.push(job); noteRounds(); setImmediate(pump); }
const ownLimit = j => ['test', 'recheck', 'morning'].includes(j.kind);
function noteJob(patch) { if (!busy) return; Object.assign(busy, patch); jwrite(JOB_FILE, busy); }
const pendingTests = vid => { const jobs = [busy, ...queue].filter(j => j && (j.kind === 'test' || j.kind === 'recheck')); return { all: jobs.length, mine: jobs.filter(j => j.vid === vid).length }; };
function queuePos(vid) { const i = queue.findIndex(q => q.vid === vid); return i < 0 ? 0 : i + 1; }
function enqueue(job) {
  // Shopping is the only thing she can't do without Gemini: it chooses every step. Said before anything is counted, saved or rewound.
  if ((job.kind === 'visit' || job.kind === 'retry') && brain.resting() === 'allowance') return say(job.vid, 'desk', ownWords.shut('allowance'));
  if (!ownLimit(job) && countToday() >= LIMITS.visitsPerDay) return say(job.vid, 'desk', `Doris has done all the shopping she's allowed today (${LIMITS.visitsPerDay} visits). She'll be back tomorrow, jumper and all.`);
  if (busy?.vid === job.vid || queue.some(q => q.vid === job.vid)) return say(job.vid, 'desk', 'Doris is already on it. One errand at a time, please!', { note: 'already on it' });
  if (queue.length >= QUEUE_MAX) return say(job.vid, 'desk', `Doris's queue is full just now (${queue.length} waiting). Please try again in a few minutes.`, { note: 'queue full' });
  queue.push(job); noteQueue();
  if (busy) say(job.vid, 'desk', `Doris is mid-shop for someone else. You're number ${queuePos(job.vid)} in the queue. Grab a mince pie, she won't be long.`, { note: 'queued' });
  pump(); return true;
}
async function pump() {
  if (busy || !(queue.length || rounds.length)) return;
  const job = queue.shift() || rounds.shift(); busy = job; job.started = new Date().toISOString(); jwrite(JOB_FILE, job); noteQueue(); noteRounds(); if (!ownLimit(job)) countToday(1);   // site tests and morning visits have their own limits
  try { await (job.kind === 'morning' ? C.run(job) : job.kind === 'test' || job.kind === 'recheck' ? T.run(job) : job.kind === 'retry' ? retry(job) : visit(job)); }
  catch (e) { say(job.vid, 'desk', `Something broke on the way: ${plain(e)}`); console.error(e); }
  finally { busy = null; try { fs.unlinkSync(JOB_FILE); } catch {} setImmediate(pump); }
}
// After a restart: the job that was running is said out loud, never dropped silently. Her save from it is cleaned
// up. A site test starts again once (it was not counted); a shopping visit is not repeated without being asked.
// Whoever was waiting keeps their place: nothing of theirs had started.
setTimeout(async () => {
  const j = interrupted; if (!j && !waiting.length && !roundsLeft.length) return C.tick(); if (j && !busy) try { fs.unlinkSync(JOB_FILE); } catch {}
  for (let i = 0; i < 30; i++) { const st = await hands('/status', undefined, 4000).catch(() => null); if (st?.ok) break; await new Promise(ok => setTimeout(ok, 2000)); }   // her computer may still be coming back from a rewind
  if (j?.saveId) await hands('/forget', { id: j.saveId }).catch(() => null);
  const test = j && (j.kind === 'test' || j.kind === 'recheck');
  if (test && !j.restarted) { say(j.vid, 'desk', "Doris's front desk restarted in the middle of your test. It didn't use up a test, and she's starting it again from the beginning.", { note: 'restarted' }); enqueue({ ...j, saveId: undefined, doing: undefined, restarted: true }); }
  else if (test) say(j.vid, 'desk', "Doris's front desk restarted in the middle of your test again, so she has stopped. It didn't use up a test. Send the link again when you're ready.", { note: 'restarted' });
  else if (j?.kind === 'morning') C.interrupted(j);
  else if (j) say(j.vid, 'desk', "Doris's front desk restarted in the middle of her visit, so it stopped there. Send her again when you're ready.");
  for (const w of waiting) { say(w.vid, 'desk', "Doris's front desk restarted while you were waiting. You've kept your place.", { note: 'restarted' }); enqueue(w); }
  for (const w of roundsLeft) addRound(w);
  C.tick();
}, 2000);
setInterval(() => C.tick(), 600000).unref();   // a morning the automation missed: she goes as soon as she's awake

const isSend = el => el && el.kind === 'button';  // pressing a button can send something, so she saves first
const label = (look, ref) => look.elements.find(e => e.ref === ref);

async function visit({ vid, url, goal, returning, record }) {
  const v = visitor(vid);
  // tidy up: her saves from this visitor's earlier visits are no longer needed
  for (const old of v.visits.slice(-5)) { const ov = loadVisit(old); for (const s of ov?.saves || []) if (!s.forgotten) { const r = await hands('/forget', { id: s.id }).catch(() => null); s.forgotten = !!r?.ok; } if (ov) storeVisit(ov); }
  const id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12) + '-' + crypto.randomBytes(2).toString('hex');
  const visitRec = { id, vid, started: new Date().toISOString(), url, goal: goal || brain.GOAL, returning: !!returning, record: !!record, steps: [], saves: [], notes: [], rewinds: [], calls: [], outcome: null, complaint: null, stuckStep: null };
  v.visits.push(id); saveVisitor(v); storeVisit(visitRec);
  visitRec.fixesAtStart = { ...shop.load(vid).fixes };
  const opened = await hands('/open', { url, profile: record ? vid + '-rec' : vid, record: !!record });
  if (record) { visitRec.recOpen = { at: new Date().toISOString(), after: keepPng(visitRec, 'open-after', opened.png) }; delete opened.png; }
  if (!opened.ok) { visitRec.outcome = 'could not open'; storeVisit(visitRec); return say(vid, 'desk', `Doris couldn't open the shop: ${opened.error}`); }
  visitRec.firstScreen = { address: opened.look.address, text: opened.look.text.slice(0, 600) };
  if (returning) {
    const prev = v.visits.slice(0, -1).map(loadVisit).filter(Boolean).at(-1);
    const hours = prev ? (Date.now() - Date.parse(prev.started)) / 36e5 : null; visitRec.hoursSinceLast = hours;
    const gap = hours === null ? 'her first visit is not on record' : hours >= 24 ? `${Math.floor(hours / 24)} day(s) after her last visit` : `${hours.toFixed(1)} hours after her last visit, the same day`;
    visitRec.rememberedHer = /welcome back/i.test(opened.look.text); storeVisit(visitRec); say(vid, 'desk', `Doris is back for another visit, ${gap}. The shop's first page ${visitRec.rememberedHer ? 'greets her by name: it remembers her' : 'does not greet her: it does not seem to remember her'}.`); }
  await loop(visitRec, opened.look, LIMITS.stepsPerVisit);
}

async function loop(visitRec, look, budget) {
  const vid = visitRec.vid; let used = 0;
  while (used < budget) {
    let d;
    try { d = await brain.decide({ look, steps: visitRec.steps, notes: visitRec.notes, goal: visitRec.goal, left: budget - used }); }
    catch (e) { console.error('no decision:', e.message); visitRec.outcome = 'brain error'; storeVisit(visitRec); if (!used) countToday(-1); return say(vid, 'desk', ownWords.stopped(e.why || 'busy', used)); }   // not one step taken: it isn't counted as a visit
    const from = d.by === 'stand-in' ? 'standin' : 'doris';
    visitRec.calls.push({ at: new Date().toISOString(), by: d.by, model: d.model, ms: d.ms, tries: d.tries, usage: d.usage, prompt: d.prompt, reply: d.reply || JSON.stringify({ say: d.say, action: d.action, complaint: d.complaint }) });
    if (d.noticed) { visitRec.notes.push(`On ${look.address.replace(/^\/v\/[\w-]+/, '') || '/'}: ${d.noticed}`); }
    const kind = d.action?.kind;
    if (kind === 'done') {   // she may only say so if the words she quotes as proof are really on the screen
      const norm = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const proof = norm(d.evidence);
      if (proof.length < 6 || !norm(look.text).includes(proof)) {
        visitRec.refusedDone = (visitRec.refusedDone || 0) + 1;
        visitRec.notes.push(`You said your order was confirmed, but the words you gave as proof (${JSON.stringify(d.evidence || '')}) are not on the screen. Look at the screen again before deciding.`);
        visitRec.steps.push({ n: visitRec.steps.length + 1, at: new Date().toISOString(), action: { kind: 'done' }, label: null, address: look.address, error: 'the proof she quoted is not on the screen', changed: false, navigated: false, say: d.say || '' });
        storeVisit(visitRec); used++; continue;
      }
      visitRec.proof = d.evidence;
    }
    if (kind === 'wait') {
      const pb = visitRec.record ? (await hands('/capture', {})).png : null;
      await new Promise(ok => setTimeout(ok, 3000));
      const r = await hands('/look', {}); const changed = r.look && r.look.hash !== look.hash;
      const pa = visitRec.record ? (await hands('/capture', {})).png : null;
      const rec = visitRec.record ? { box: null, before: keepPng(visitRec, `s${visitRec.steps.length + 1}-before`, pb), after: keepPng(visitRec, `s${visitRec.steps.length + 1}-after`, pa), save: null } : null;
      const step = { rec, n: visitRec.steps.length + 1, at: new Date().toISOString(), action: { kind: 'wait' }, label: null, address: look.address, ok: !!r.ok, error: r.error || null, changed: !!changed, navigated: false, say: d.say || '' };
      if (d.say) say(vid, from, d.say, { speak: from === 'doris' });
      const s = await shot(visitRec); step.shot = s?.name || null; visitRec.steps.push(step); storeVisit(visitRec); used++;
      if (r.look) look = r.look; continue;
    }
    if (kind === 'done' || kind === 'stuck') {
      const s = await shot(visitRec);
      if (visitRec.record) { const c = await hands('/capture', {}); (visitRec.recFinal = visitRec.recFinal || []).push({ kind, at: new Date().toISOString(), png: keepPng(visitRec, `${kind}`, c.png) }); }
      visitRec.outcome = kind; visitRec.finalShot = s?.name || null; visitRec.lastLook = look;
      if (kind === 'stuck') { visitRec.complaint = d.complaint || d.say || 'I got stuck.'; visitRec.stuckStep = visitRec.steps.length; }
      storeVisit(visitRec);
      say(vid, from, kind === 'stuck' ? visitRec.complaint : (d.say || 'Done! The order is confirmed.'), { speak: from === 'doris', shot: s ? `${visitRec.id}/${s.name}` : null, outcome: kind, evidence: evidence(visitRec) });
      if (kind === 'stuck' && from === 'doris') await recallAndRemember(visitRec, look);
      if (kind === 'done') await finishVisit(visitRec);
      else say(vid, 'desk', 'Ask Doris anything about it. When you have fixed the shop, tell her "try again".');
      return;
    }
    // Every remark is kept in the record; the chat shows one when something happened: a new page, a surprise, or trouble.
    const lastStep = visitRec.steps.at(-1);
    if (d.say && (d.noticed || !lastStep || lastStep.navigated || lastStep.error || (!lastStep.changed && lastStep.action.kind === 'click'))) say(vid, from, d.say, { speak: from === 'doris' });
    const el = label(look, d.action?.ref);
    if (!el) { visitRec.steps.push({ n: visitRec.steps.length + 1, action: d.action, label: null, address: look.address, error: `there is no ${d.action?.ref} on the screen`, changed: false, navigated: false }); used++; storeVisit(visitRec); continue; }
    if (kind === 'click' && isSend(el)) {
      const lastSave = visitRec.saves.at(-1);
      if (!lastSave || lastSave.hash !== look.hash) {
        const s = await hands('/save', { comment: `${visitRec.id}-s${visitRec.steps.length + 1}` }, 180000);
        if (!s.ok) { visitRec.outcome = 'save failed'; storeVisit(visitRec); return say(vid, 'desk', `Doris couldn't save her place, so she stopped rather than carry on unsaved: ${s.error}`); }
        visitRec.saves.push({ id: s.id, beforeStep: visitRec.steps.length + 1, url: SHOP_INTERNAL + s.look.address, address: s.look.address, steps: s.steps, hash: s.look.hash, ms: s.ms, label: el.label });
        storeVisit(visitRec);
        look = s.look;
        const again = look.elements.find(e => e.kind === el.kind && e.label === el.label);
        if (!again) { visitRec.outcome = 'lost her place after saving'; storeVisit(visitRec); return say(vid, 'desk', 'After saving, the page did not come back the same, so Doris stopped.'); }
        d.action.ref = again.ref;
      }
    }
    const r = await hands('/act', { kind, ref: d.action.ref, text: d.action.text });
    let rec = null;
    if (r.rec) { rec = { box: r.rec.box, before: keepPng(visitRec, `s${visitRec.steps.length + 1}-before`, r.rec.before), after: keepPng(visitRec, `s${visitRec.steps.length + 1}-after`, r.rec.after), save: (visitRec.saves.at(-1)?.beforeStep === visitRec.steps.length + 1) ? visitRec.saves.at(-1).id : null }; delete r.rec; }
    const step = { rec, n: visitRec.steps.length + 1, at: new Date().toISOString(), action: d.action, label: el.label, kind: el.kind, address: look.address, ok: !!r.ok, error: r.error || null, changed: !!r.changed, navigated: !!r.navigated, say: d.say || '' };
    const s = await shot(visitRec); step.shot = s?.name || null;
    visitRec.steps.push(step); storeVisit(visitRec); used++;
    if (r.look) look = r.look;
  }
  visitRec.outcome = 'out of steps'; visitRec.lastLook = look; storeVisit(visitRec);
  say(vid, 'desk', `Doris used all ${budget} steps she's allowed for one go and stopped there.`);
}
const evidence = v => v.steps.slice(-4).map(s => ({ n: s.n, shot: s.shot ? `${v.id}/${s.shot}` : null, what: `${s.action.kind} ${s.label || '(no label)'}${s.action.kind === 'type' ? ' = ' + s.action.text : ''}`, result: s.error ? 'failed' : s.navigated ? 'new page' : s.changed ? 'page changed' : 'nothing changed' }));

// Her memory of problems (Pinecone). Only her own complaint goes in; a match is only claimed when a real earlier
// record on the same page is close enough, and the count is the true number of those records.
const pageOf = a => String(a || '').replace(/^\/v\/[\w-]+/, '').replace(/[?#].*$/, '') || '/';
const PAGE_NAMES = { '/': 'shop front', '/basket': 'basket', '/checkout/details': '"Your details"', '/checkout/delivery': '"Delivery"', '/checkout/review': '"Review and pay"' };
const ago = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 2 ? 'just now' : m < 120 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };
async function recallAndRemember(visitRec, look) {
  const page = pageOf(look.address), go = (visitRec.earlier || []).length + 1, id = `${visitRec.id}#${go}`, at = new Date().toISOString();
  try {
    const r = await memory.recall(visitRec.complaint, page, visitRec.id);
    if (!r.ok) { if (r.reason !== 'memory is off') console.error('memory:', r.reason); return; }
    const mem = { go, page, count: r.count, lastAt: r.lastAt, best: r.best, scores: r.scores, threshold: memory.THRESHOLD, matched: r.count > 0 };
    if (mem.matched) { mem.text = `she has met this problem before: ${r.count} time${r.count === 1 ? '' : 's'} on the ${PAGE_NAMES[page] || page} page, most recently ${ago(r.lastAt)}.`; say(visitRec.vid, 'memory', `Doris's memory: ${mem.text}`); }
    const w = await memory.remember({ id, text: visitRec.complaint, page, at });
    mem.saved = w.ok ? { id: go, at } : null; if (!w.ok) console.error('memory:', w.reason);
    (visitRec.memories = visitRec.memories || []).push(mem); visitRec.memory = mem; storeVisit(visitRec);
  } catch (e) { console.error('memory failed:', plain(e)); }
}

async function finishVisit(visitRec) {
  visitRec.ended = new Date().toISOString(); storeVisit(visitRec);
  for (const s of visitRec.saves) { const r = await hands('/forget', { id: s.id }).catch(() => null); s.forgotten = !!r?.ok; }
  storeVisit(visitRec);
  (async () => {   // the report and Box never hold Doris up, and a failure there changes nothing else
    let pdf = null;
    try { pdf = await report.pdf(report.build(visitRec, path.join(DATA, 'shots', visitRec.id))); fs.mkdirSync(path.join(DATA, 'reports'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'reports', `${visitRec.id}.pdf`), pdf); }
    catch (e) { console.error('report failed:', e.message); }
    const r = await box.saveVisit(visitRec, path.join(DATA, 'shots', visitRec.id), pdf);
    visitRec.box = r; storeVisit(visitRec);
    if (r?.ok) say(visitRec.vid, 'desk', `Her report, screenshots and notes are saved in the shopkeeper's Box.`); else if (r?.reason !== 'Box is not connected') console.error('Box:', r?.reason);
  })().catch(e => console.error('Box:', e.message));
}

async function retry({ vid }) {
  const v = visitor(vid); const visitRec = loadVisit(v.visits.at(-1));
  if (!visitRec || visitRec.outcome !== 'stuck') return say(vid, 'desk', "There's nothing to try again yet. Send Doris the shop link first.");
  const save = visitRec.saves.filter(s => s.beforeStep <= visitRec.stuckStep + 1 && !s.forgotten).at(-1);
  if (!save) return say(vid, 'desk', 'Doris had not saved before she got stuck, so she cannot rewind. Send her the link again to start over.');
  say(vid, 'desk', `Rewinding Doris's whole computer to just before step ${save.beforeStep} ("${save.label}")…`);
  visitRec.fixesAtRetry = { ...shop.load(vid).fixes };
  const t0 = Date.now(), asked = new Date().toISOString(); if (busy) busy.phase = 'rewinding';
  const before = await hands('/status');
  const r = await hands('/rewind', { to: save.id });
  if (!r.ok) return say(vid, 'desk', `The rewind was refused: ${r.error}`);
  // Whoever asks for a rewind gets no answer from the machine after it restarts. So wait for a new boot id.
  let st = null;
  for (let i = 0; i < 120; i++) { await new Promise(ok => setTimeout(ok, 1000)); st = await hands('/status', undefined, 5000).catch(() => null); if (st?.ok && st.boot !== before.boot) break; st = null; }
  if (!st) { visitRec.rewinds.push({ to: save.id, ok: false, at: new Date().toISOString() }); storeVisit(visitRec); return say(vid, 'desk', 'Doris\'s computer did not come back within two minutes of the rewind.'); }
  const back = await hands('/resume', { url: save.url, steps: save.steps, profile: visitRec.record ? vid + '-rec' : vid, record: visitRec.record });
  const ms = Date.now() - t0, backAt = new Date().toISOString(); if (busy) busy.phase = null;
  const basket = back.ok ? Number((back.look.text.match(/Basket \((\d+)\)/) || [])[1] || 0) > 0 : false;   // checked by the program on the page she is back on
  const onShop = back.ok && back.look.address.startsWith(`/v/${vid}/`);
  if (visitRec.record) {
    const dir = path.join(DATA, 'footage', visitRec.id); fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'rewind.txt'), [`asked ${asked}`, `GET /status before -> ${JSON.stringify(strip(before))}`, `POST /rewind {"to":"${save.id}"} -> ${JSON.stringify(strip(r))}`,
      `GET /status after (first answer with a new boot id) -> ${JSON.stringify(strip(st))}`, `POST /resume -> ${JSON.stringify(strip(back))}`, `back ${backAt}`, `seconds ${(ms / 1000).toFixed(1)}`, `basket still full: ${basket}`, `on the shop's page: ${onShop}`, ''].join('\n'));
  }
  const samePage = back.ok && back.look.address === save.address, valuesBack = !!back.verified?.all;
  const really = samePage && valuesBack && st.boot !== before.boot;
  visitRec.rewinds.push({ asked, back: backAt, basket, onShop, to: save.id, ok: really, ms, bootBefore: before.boot, bootAfter: st.boot, replayed: back.replayed, at: new Date().toISOString(), samePage, valuesBack, verified: back.verified, pageUnchanged: back.look?.hash === save.hash });
  if (!back.ok) { storeVisit(visitRec); return say(vid, 'desk', `Doris came back but could not reopen her page: ${back.error}`); }
  const lastMem = (visitRec.memories || []).at(-1);
  if (lastMem?.saved) {   // the rewind took her computer back to before she got stuck; her memory is not on that computer
    const h = await memory.has(`${visitRec.id}#${lastMem.saved.id}`).catch(e => ({ ok: false, reason: plain(e) }));
    lastMem.afterRewind = { checkedAt: new Date().toISOString(), ...h }; storeVisit(visitRec);
    if (h.ok) say(vid, 'memory', h.found ? `Doris's memory is kept outside her computer, so the rewind didn't erase it: her note about this problem, saved at ${new Date(h.at).toISOString().slice(11, 19)} UTC before the rewind, is still there.` : 'Her note about this problem was not found in her memory after the rewind.');
  }
  say(vid, 'desk', `Rewound in ${(ms / 1000).toFixed(1)}s. New boot: yes. Same page: ${samePage ? 'yes' : 'NO (' + back.look.address + ')'}. What she had filled in: ${back.verified.checked ? (valuesBack ? `all ${back.verified.checked} back` : `NOT all back (${back.verified.items.filter(x => !x.ok).map(x => x.label || '?').join(', ')})`) : 'nothing to restore'}.${back.look.hash === save.hash ? '' : ' The page itself looks different now, which is what a fix does.'}`);
  if (!really) { visitRec.outcome = 'rewind not clean'; storeVisit(visitRec); return say(vid, 'desk', 'Doris is not exactly where she saved, so she will not carry on from here. Send her the link to start over.'); }
  visitRec.notes.push('The shopkeeper says they fixed something, and you have been put back on this page just as you were before you got stuck. Try again from here.');
  visitRec.earlier = (visitRec.earlier || []).concat([{ steps: visitRec.steps.slice(save.beforeStep - 1), complaint: visitRec.complaint, outcome: visitRec.outcome, finalShot: visitRec.finalShot, lastAddress: visitRec.lastLook?.address }]);
  visitRec.outcome = null; visitRec.complaint = null;
  visitRec.steps = visitRec.steps.slice(0, save.beforeStep - 1);
  storeVisit(visitRec);
  await loop(visitRec, back.look, LIMITS.stepsPerRetry);
}

async function ask(vid, question) {
  const v = visitor(vid); const visitRec = v.visits.length ? loadVisit(v.visits.at(-1)) : null;
  const fromNotes = why => say(vid, 'doris', ownWords.answer(question, why, { mornings: C.notes(vid), shop: visitRec }), { own: true });
  if (brain.resting()) return fromNotes(brain.resting());
  let jpeg = null; if (visitRec?.finalShot) try { jpeg = fs.readFileSync(path.join(DATA, 'shots', visitRec.id, visitRec.finalShot)).toString('base64'); } catch {}
  try { const a = await brain.answer({ question, visit: visitRec, look: visitRec?.lastLook, jpeg }); say(vid, a.by === 'stand-in' ? 'standin' : 'doris', a.text); if (visitRec) { visitRec.calls.push({ at: new Date().toISOString(), by: a.by, model: a.model, ms: a.ms, usage: a.usage, question, reply: a.text }); storeVisit(visitRec); } }
  catch (e) { console.error('answer failed:', e.message); fromNotes(e.why || 'busy'); }
}

// ---------- what the person types ----------
function shopLinkFor(vid, text, host) {
  const m = String(text).match(/https?:\/\/[^\s<>"']+/i); if (!m) return null;
  let u; try { u = new URL(m[0]); } catch { return { bad: true }; }
  const own = [host, 'localhost', '127.0.0.1'].includes(u.host) || u.host.split(':')[0] === (host || '').split(':')[0] || u.hostname === new URL(SHOP_INTERNAL).hostname;
  const pm = u.pathname.match(/^(?:\/shop)?\/v\/([\w-]+)(\/.*)?$/);
  if (!own || !pm || pm[1] !== vid) return { bad: true };
  return { url: `${SHOP_INTERNAL}/v/${vid}${pm[2] || '/'}${u.search}` };
}
// Doris the tester: site tests from a pasted link (with proof), the jumper-shop test in one press, and rechecks.
const T = testerDesk.create({ DATA, say, hands, visitor, saveVisitor, enqueue, box, pdf: report.pdf, SHOP_INTERNAL, plain, pending: pendingTests, noteJob, about: vid => C.about(vid), notes: vid => C.notes(vid), tested: (vid, rec) => C.tested(vid, rec), nameOf: c => C.nameOf(c) });
// Doris looks after a site: the morning visits, her letters, and how she knocks (desk/morning.js, desk/knock.js).
const K = knockMod.create({ DATA });
const C = morningDesk.create({ DATA, say, hands, visitor, saveVisitor, enqueue, addRound, booking, knocker: K, SHOP_INTERNAL, secret: T.SECRET });
async function chat(vid, text, host) {
  text = String(text || '').trim().slice(0, 500); if (!text) return;
  say(vid, 'you', text); C.came(vid);
  // a link, with or without https://, and without the comma or bracket after it
  let found = T.findLink(text), link = found ? shopLinkFor(vid, found.url, host) : null;
  // a link to someone's own site: a site test (with proof). Links to this page or Doris's own shop never are.
  const ownHost = h => { try { const u = new URL(found.url); if (/^\/s\/[\w-]+(\/|$)/.test(u.pathname) && /^https?:$/.test(u.protocol)) return false;   // our public sample sites can be tested like anyone's site, with a proof code
    return [h, 'localhost', '127.0.0.1'].includes(u.host) || u.hostname === (h || '').split(':')[0] || u.hostname === new URL(SHOP_INTERNAL).hostname || /\.sprites?\.(app|dev|internal)$/i.test(u.hostname); } catch { return true; } };
  if (link?.bad && !ownHost(host)) { if (await T.chat(vid, found)) return; if (found.schemeless) found = link = null; }   // "index.html" is not a link
  if (link?.bad) return say(vid, 'desk', 'Doris only visits the Jolly Jumpers shop shown on this page. That keeps her out of trouble, and keeps strangers from sending her anywhere else.');
  if (link) { visitor(vid).lastKind = 'visit'; const v = visitor(vid); const record = !!v.recordNext; if (record) { v.recordNext = false; saveVisitor(v); } return enqueue({ kind: 'visit', vid, url: link.url, record }); }
  if (!found && !T.isQuestion(text)) { const h = C.hears(vid, text); if (h === 'full') return T.full(vid, C.care(vid)); if (h) return; }   // "look after my site", "stop coming", "go round now"
  if (T.wantsRecheck(vid) && !T.isQuestion(text) && /\b(fixed|check again|recheck|test again|try again|go again|have another go|try it again)\b/i.test(text)) return T.recheck(vid);
  if (/\b(try again|retry|go again|have another go|try it again)\b/i.test(text)) return enqueue({ kind: 'retry', vid });
  if (busy?.vid === vid) return say(vid, 'desk', "She's concentrating. Ask her when she's finished this go.");
  // Questions use the AI too, so they have their own limits: one at a time each, 10 a day each, 150 a day for everyone.
  const f = path.join(DATA, 'days.json'), d = jread(f, {}), qk = `questions ${today()}`, vk = `questions ${today()} ${vid}`;
  if (asking.has(vid)) return say(vid, 'desk', 'One question at a time, please. She is still answering the last one.');
  const free = !!brain.resting();   // answered from her notes: nothing of the allowance is used, so it isn't counted
  if (!free) { if ((d[vk] || 0) >= LIMITS.questionsPerVisitor || (d[qk] || 0) >= LIMITS.questionsPerDay) return say(vid, 'desk', "Doris has answered all the questions she's allowed today. She'll be back tomorrow.");
  d[qk] = (d[qk] || 0) + 1; d[vk] = (d[vk] || 0) + 1; jwrite(f, d); }
  asking.add(vid); try { if (T.wantsAnswer(vid) && await T.answer(vid, text)) return; return await ask(vid, text); } finally { asking.delete(vid); }   // after a site test: answered from that test
}
const asking = new Set();

// ---------- web ----------
const svgCache = new Map();
function dorisSvg(face, lights, crop) { const k = `${face}${lights}${crop}`; if (!svgCache.has(k)) svgCache.set(k, doris({ face, lights, crop })); return svgCache.get(k); }
// The knitting on the page: one square for each stretch between two saves, labelled by where that stretch began.
const ICONS = [[/\/checkout\/review/, 'gift'], [/\/checkout\/delivery/, 'van'], [/\/checkout\/details/, 'form'], [/\/basket/, 'basket'], [/\/p\//, 'jumper'], [/.*/, 'shop']];
const iconFor = a => ICONS.find(([re]) => re.test(String(a || '').replace(/^\/v\/[\w-]+/, '')))[1];
function knit(v) {
  if (!v) return null;
  const squares = [{ icon: 'shop' }, ...v.saves.map(s => ({ icon: iconFor(s.address) }))];
  let stuckSquare = null;
  if (v.outcome === 'stuck') stuckSquare = v.saves.filter(s => s.beforeStep <= v.stuckStep + 1).length;
  return { squares, stuckSquare, done: v.outcome === 'done' };
}
const PAGE = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
// the page's own files (styles, scripts, fonts, drawings), kept long by the browser and compressed: desk/page-files.js, if the page has any
let files = null; try { files = require('./page-files'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
const sendText = (req, res, type, text, headers) => { if (files) return files.send(req, res, 200, type, text, headers); res.writeHead(200, { 'content-type': type, ...headers }); res.end(text); };
const JS = 'text/javascript; charset=utf-8', filed = n => fs.readFileSync(path.join(__dirname, n));
const STATIC = {   // what a browser needs for her knock
  '/knock.js': [filed('knock-page.js'), JS], '/sw.js': [filed('knock-worker.js'), JS],
  '/manifest.webmanifest': [JSON.stringify({ name: 'Doris', short_name: 'Doris', start_url: '/', scope: '/', display: 'standalone', background_color: '#FFF3E2', theme_color: '#5A2A8C', icons: [192, 512].map(n => ({ src: `/doris/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) }), 'application/manifest+json'],
  '/doris/icon-192.png': [filed('icon-192.png'), 'image/png', 'public, max-age=604800'], '/doris/icon-512.png': [filed('icon-512.png'), 'image/png', 'public, max-age=604800'],
};
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; })); }
const body = req => new Promise(done => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); }); req.on('end', () => done(d)); });
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (files && files.serve(req, res, url.pathname)) return;
    // Snip & Style, our sample booking site: each visitor's copy is public at /s/<site>/ so it can be tested like
    // anyone's site (with a proof code). No cookie, no settings here: those are only at /site/v/<visitor>/keeper.
    const pub = url.pathname.match(/^\/s\/([a-f0-9]{10})(\/.*)?$/);
    if (pub && !booking.exists(pub[1])) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found'); }
    if (pub) { if (!pub[2]) { res.writeHead(301, { location: `/s/${pub[1]}/` }); return res.end(); } return booking.handle(req, res, { base: `/s/${pub[1]}`, key: pub[1], keeper: false }); }
    let vid = cookies(req).desk_vid; const fresh = !/^[a-f0-9]{16}$/.test(vid || '');
    if (fresh) vid = crypto.randomBytes(8).toString('hex');
    const setCookie = fresh ? { 'set-cookie': `desk_vid=${vid}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly` } : {};
    if (url.pathname === '/' && req.method === 'GET') { C.came(vid); return sendText(req, res, 'text/html; charset=utf-8', PAGE, { 'cache-control': 'no-store', ...setCookie }); }
    const bsm = url.pathname.match(/^\/site\/v\/([\w-]+)(\/.*)?$/);   // the visitor's own copy of the sample booking site, with owner switches
    if (bsm) { if (bsm[1] !== vid) { res.writeHead(303, { location: `/site/v/${vid}/keeper`, ...setCookie }); return res.end(); } return booking.handle(req, res, { base: `/site/v/${vid}`, key: siteKey(vid), keeper: true }); }
    const sm = url.pathname.match(/^\/shop\/v\/([\w-]+)(\/.*)?$/);
    if (sm) { if (sm[1] !== vid) { res.writeHead(303, { location: `/shop/v/${vid}/`, ...setCookie }); return res.end(); } return shop.handle(req, res, { base: `/shop/v/${vid}`, key: vid, keeper: true }); }
    if (url.pathname === '/api/state') {
      const v = visitor(vid); const after = Number(url.searchParams.get('after') || 0);
      const last = v.visits.length ? loadVisit(v.visits.at(-1)) : null;
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', ...setCookie });
      return res.end(JSON.stringify({ vid, shopUrl: `/shop/v/${vid}/`, messages: v.messages.filter(m => m.n > after), fixes: shop.load(vid).fixes, fixNames: FIXES,
        busy: busy ? (busy.vid === vid ? 'you' : 'someone') : null, queue: queuePos(vid), brain: (await brain.connected()) ? `Gemini (${brain.MODEL}) via Fly.io connector${{ allowance: ', which has used up its free allowance for now, so she answers from her own notes', busy: ', which isn’t answering just now, so she answers from her own notes' }[brain.resting()] || ''}` : 'STAND-IN (not AI, not Doris)',
        ...C.view(vid, `https://${req.headers.host}`), ...T.view(vid, busy?.vid === vid ? busy : null),
        limits: { ...LIMITS, ...T.LIM }, today: countToday(), tests: T.used(vid), siteTest: T.wantsRecheck(vid), sampleSite: { url: `https://${req.headers.host}/s/${siteKey(vid)}/`, owner: `/site/v/${vid}/keeper` }, phase: busy?.vid === vid ? (busy.phase || (busy.kind === 'morning' ? 'morning' : 'shopping')) : null, knit: knit(last), box: !!(await box.connected()), voice: !!(await voice.connected()),
        visit: last && { id: last.id, outcome: last.outcome, steps: last.steps.map(s => ({ n: s.n, what: `${s.action.kind} ${s.label || '(no label)'}`, result: s.error ? 'failed' : s.navigated ? 'new page' : s.changed ? 'changed' : 'nothing changed', shot: s.shot ? `${last.id}/${s.shot}` : null })), saves: last.saves.length, rewinds: last.rewinds } }));
    }
    if (url.pathname === '/api/chat' && req.method === 'POST') { const b = JSON.parse(await body(req) || '{}'); json(res, 200, { ok: true }); return chat(vid, b.text, req.headers.host); }
    if (url.pathname === '/api/test-demo' && req.method === 'POST') { json(res, 200, { ok: true }); return T.demo(vid); }   // the one press: test the jumper shop
    if (url.pathname === '/api/go' && req.method === 'POST') {   // the "Send her to the jumper shop" button: no link to type, and none shown
      json(res, 200, { ok: true }); say(vid, 'you', 'Hi Doris, please try my shop, Jolly Jumpers.');
      const v = visitor(vid); v.lastKind = 'visit'; const record = !!v.recordNext; if (record) { v.recordNext = false; saveVisitor(v); }
      return enqueue({ kind: 'visit', vid, url: `${SHOP_INTERNAL}/v/${vid}/`, record });
    }
    if (url.pathname === '/api/keeper' && req.method === 'POST') { const b = JSON.parse(await body(req) || '{}'); const s = shop.load(vid); if (b.fix in FIXES) { s.fixes[b.fix] = !!b.on; shop.store(vid, s); } return json(res, 200, { fixes: s.fixes }); }
    const shotm = url.pathname.match(/^\/api\/shot\/([\w-]+)\/(\d{3}\.jpg)$/);
    if (shotm) { const vr = loadVisit(shotm[1]); if (!vr || vr.vid !== vid) return json(res, 404, { error: 'not yours' }); const f = path.join(DATA, 'shots', shotm[1], shotm[2]); if (!fs.existsSync(f)) return json(res, 404, {}); res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' }); return fs.createReadStream(f).pipe(res); }
    // ---------- a site she looks after ----------
    const caring = url.pathname.match(/^\/api\/care\/(take|stop|go|leave|seen|full)$/);
    if (caring && req.method === 'POST') {
      const b = JSON.parse(await body(req) || '{}'); C.came(vid);
      return json(res, 200, await ({ take: () => C.take(vid), stop: () => C.stop(vid, b.forget === true), go: () => C.go(vid), leave: () => C.leave(vid, String(b.key || ''), b.on !== false), seen: () => C.seen(vid), full: () => ({ ok: T.full(vid, C.care(vid)) }) })[caring[1]]());
    }
    if (url.pathname === '/api/recheck' && req.method === 'POST') {   // the page's own "Check again": always means their last test, also when she has been to the jumper shop since (typed, the same words would then be taken for a question)
      if (!visitor(vid).lastTest) return json(res, 400, { error: 'There’s no test to check again yet.' });
      C.came(vid); say(vid, 'you', 'I’ve fixed it, check again please!'); T.recheck(vid); return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/morning-demo' && req.method === 'POST') { const b = JSON.parse(await body(req) || '{}'); return json(res, 200, C.demo(vid, b.what)); }   // a judge's one press: something breaks on our sample site, and she goes round
    const pm = url.pathname.match(/^\/api\/care\/pic\/(l-[a-f0-9]{16})\/(\d-(?:now|before)\.jpg)$/);
    if (pm) { const f = C.pic(vid, pm[1], pm[2]); if (!f) return json(res, 404, { error: 'not yours' }); res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' }); return fs.createReadStream(f).pipe(res); }
    // their own link: opens her page as them on another device (a phone, so she can knock there)
    const own = url.pathname.match(/^\/mine\/([a-f0-9]{48})$/);
    if (own) { const who = C.byToken(own[1]); if (!who) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'referrer-policy': 'no-referrer' }); return res.end('This link no longer opens anything.'); }
      res.writeHead(303, { location: '/', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'set-cookie': `desk_vid=${who}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly` }); return res.end(); }
    // ---------- her knock (a browser notification) ----------
    if (url.pathname === '/api/knock/key') return json(res, 200, { key: K.publicKey });
    if (url.pathname === '/api/knock/on' && req.method === 'POST') { const r = K.on(vid, JSON.parse(await body(req) || '{}')); json(res, 200, r); if (r.ok) K.knock(vid, { title: "It's only me, love.", body: "That's how I'll knock when there's a letter.", open: '/' }); return; }
    if (url.pathname === '/api/knock/off' && req.method === 'POST') { const b = JSON.parse(await body(req) || '{}'); return json(res, 200, K.off(vid, b.endpoint)); }
    const st = STATIC[url.pathname]; if (st && req.method === 'GET') { res.writeHead(200, { 'content-type': st[1], 'cache-control': st[2] || 'no-cache' }); return res.end(st[0]); }
    // ---------- their last test, as data, with its pictures and the report ----------
    const tm = url.pathname.match(/^\/api\/test\/(latest|\d{12}-[a-f0-9]{4})(?:\/([\w-]+\.jpg|report\.pdf))?$/);
    if (tm && req.method === 'GET') {
      const id = tm[1] === 'latest' ? T.latest(vid) : tm[1]; if (!id || !T.owns(vid, id)) return json(res, 404, { error: 'not yours' });
      if (!tm[2]) return json(res, 200, T.data(vid, id));
      const f = T.file(id, tm[2]); if (!f) return json(res, 404, { error: 'not there' });
      res.writeHead(200, { 'content-type': tm[2].endsWith('.pdf') ? 'application/pdf' : 'image/jpeg', 'cache-control': 'private, max-age=86400', ...(tm[2].endsWith('.pdf') ? { 'content-disposition': 'inline; filename="doris-report.pdf"' } : {}) }); return fs.createReadStream(f).pipe(res);
    }
    if (url.pathname === '/health') return json(res, 200, { ok: true });
    const vm = url.pathname.match(/^\/api\/voice\/(\d{1,6})\.mp3$/);
    if (vm) {   // only this visitor's own messages, and only the lines the server marked as Doris's
      const m = visitor(vid).messages.find(x => x.n === Number(vm[1]));
      if (!m || m.from !== 'doris' || !m.speak) return json(res, 404, { error: 'no such line' });
      const allowNew = () => { const f = path.join(DATA, 'days.json'), d = jread(f, {}), k = `voice ${today()}`, kv = `voice ${today()} ${vid}`;
        if ((d[k] || 0) >= LIMITS.voicePerDay || (d[kv] || 0) >= LIMITS.voicePerVisitor) return false; d[k] = (d[k] || 0) + 1; d[kv] = (d[kv] || 0) + 1; jwrite(f, d); return true; };
      const r = await voice.speak(m.text, allowNew);
      if (!r.mp3) return json(res, r.status || 502, { error: r.error });
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': r.mp3.length, 'cache-control': 'private, max-age=86400' }); return res.end(r.mp3);
    }
    const dm = url.pathname.match(/^\/doris\/(unimpressed|thinking|stuck|happy)-([012])-(full|bust)\.svg$/);
    if (dm) return sendText(req, res, 'image/svg+xml', dorisSvg(dm[1], Number(dm[2]), dm[3]), { 'cache-control': 'public, max-age=86400' });
    json(res, 404, { error: 'not found' });
  } catch (e) { console.error(e); try { json(res, 500, { error: 'failed' }); } catch {} }
}).listen(Number(process.env.PORT || 8080), () => console.log('front desk on', process.env.PORT || 8080));

// The two private doors: only programs on this machine can reach them (bound to 127.0.0.1, not served by the
// Sprite's public address), and they still need the token in data/revisit-token.
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const given = String(req.headers['x-revisit-token'] || '');
    if (req.method !== 'POST' || given.length !== REVISIT_TOKEN.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(REVISIT_TOKEN))) return json(res, 403, { error: 'no' });
    // the morning round: the automation starts it, then asks how many visits are left until there are none
    if (url.pathname === '/morning') return json(res, 200, { ok: true, visits: C.startRound('round') });
    if (url.pathname === '/morning-left') return json(res, 200, { ok: true, left: rounds.length + (busy?.kind === 'morning' && !busy.demo && busy.how !== 'hand' ? 1 : 0), queue: queue.length });
    const b = JSON.parse(await body(req) || '{}'); if (!/^[a-f0-9]{16}$/.test(b.vid || '')) return json(res, 400, { error: 'which visitor?' });
    if (url.pathname === '/record-next') { const v = visitor(b.vid); v.recordNext = true; saveVisitor(v); return json(res, 200, { ok: true }); }   // the next visit is recorded for the film
    if (url.pathname === '/revisit') { enqueue({ kind: 'visit', vid: b.vid, url: `${SHOP_INTERNAL}/v/${b.vid}/`, goal: brain.RETURN_GOAL, returning: true }); return json(res, 200, { ok: true, queued: true }); }   // the scheduled second visit
    json(res, 404, { error: 'not found' });
  } catch (e) { try { json(res, 500, { error: 'failed' }); } catch {} }
}).listen(Number(process.env.PRIVATE_PORT || 8079), '127.0.0.1', () => console.log('private door on 127.0.0.1:', process.env.PRIVATE_PORT || 8079));

// Doris's browser sees the shop here. No shopkeeper panel on this side.
// healthy practice pages, only on the test copy (for proving there are no false alarms); never on the live page
const HEALTHY = process.env.DORIS_FIXTURES === '1' ? require('./test-healthy-sites') : null;
const HELD = process.env.DORIS_FIXTURES === '1' ? require('./test-held-sites') : null;   // forms that send in every way there is, for proving that a held press lets nothing out
http.createServer((req, res) => {
  if (HELD && /^\/held\//.test(new URL(req.url, 'http://x').pathname)) return HELD.handle(req, res);
  if (HEALTHY && /^\/healthy\//.test(new URL(req.url, 'http://x').pathname)) return HEALTHY.handle(req, res);
  const bm = new URL(req.url, 'http://x').pathname.match(/^\/s\/([\w-]+)/);   // the sample booking site, for site tests
  if (bm) return booking.handle(req, res, { base: `/s/${bm[1]}`, key: bm[1], keeper: false });
  const m = new URL(req.url, 'http://x').pathname.match(/^\/v\/([\w-]+)/);
  if (!m) { res.writeHead(404); return res.end('Jolly Jumpers: no shop here'); }
  shop.handle(req, res, { base: `/v/${m[1]}`, key: m[1], keeper: false });
}).listen(Number(process.env.SHOP_PORT || 8081), () => console.log('shop for Doris on', process.env.SHOP_PORT || 8081));

module.exports = { chat, enqueue, visitor, loadVisit, hands, LIMITS, care: C, tests: T };
