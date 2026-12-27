// The heart of Doris the tester: at a step that matters (a form), save her whole computer once, then try the form
// several ways, rewinding to that same save between tries. A problem only counts if it shows again from the same save.
// A rewind restores HER computer (browser, cookies, what she typed), not the website's own server: anything the
// site stored (a booking, an account) stays stored. Each try therefore uses its own made-up email address.
// Facts only: what was on the screen, error answers, script errors, failed requests. Invented details only.
'use strict';

const nap = ms => new Promise(ok => setTimeout(ok, ms));
const ACCENTED = 'Zoë Ångström-Łukasiewicz';
const LONG = 'Zoë Ångström-Łukasiewicz ' + 'Featherstonehaugh-Ollerenshaw '.repeat(4);
const { pickForm, valueFor: fitValue, OPTIONAL_TICK, PLACEHOLDER } = require('./tester-form');
// Wordings that mean "it went through" and "fill this in", looked for only in text that is NEW after the press
// (a page that already said "Fields marked * are required" or "Thank you for visiting" proves nothing).
const CONFIRM = /thank you|thanks|you're booked|you are booked|is booked|booked!|confirmed|success|received|we'll be in touch|we will be in touch|we'll (get back|reply|call|email|contact)|we will (get back|reply|call|email|contact)|(is|are) reserved|you're on the list|you are on the list|message sent|request sent|all done|all set|see you (on|soon|then)|got it|welcome aboard|(appointment|booking|reservation|order|request|message|enquiry) (is|has been) (set|made|sent|placed|booked|received|submitted|confirmed|scheduled)|has been (sent|submitted|received|booked|confirmed|placed|reserved|scheduled)|submitted|reference (number|code)|booking reference|changes saved|details saved|(has|have) been (saved|updated)/i;
const MESSAGE = /please (fill|enter|add|provide|choose|select|tick|check|complete|correct|use|give)|required|missing|doesn't look right|does not look right|not valid|invalid|is needed|can't be (blank|empty)|cannot be (blank|empty)|must (be|have|contain|include)|too (long|short)|enter (a|an|your)|choose (a|an|your)|select (a|an|your)|there (was|were|is|are) (a |an |some )?(problem|error)|fix the following|try again/i;
const COUNT = /(bookings?|orders?|entries)[^:\n]{0,80}:\s*(\d+)/i;   // e.g. 'Bookings under x@y: 2'

const TRIES = [
  { id: 'normal', title: 'The normal way', how: 'filled every box with sensible made-up details and pressed the button once' },
  { id: 'empty', title: 'Left empty', how: 'pressed the button without filling anything in' },
  { id: 'email', title: 'A wrong email', how: 'filled the form normally but typed "not-an-email" as the email' },
  { id: 'long', title: 'Very long text', how: `typed a ${LONG.trim().length}-letter name ("${LONG.trim().slice(0, 24)}…")` },
  { id: 'accents', title: 'Accented letters', how: 'typed the short name "Zoë Ångström-Łukasiewicz"' },
  { id: 'twice', title: 'Pressed twice', how: 'filled the form normally and pressed the button twice quickly' },
  { id: 'backforward', title: 'Back and forward', how: 'sent the form, then pressed the browser\'s back button and then forward' },
  { id: 'reload', title: 'Reload halfway', how: 'filled the first box only, then reloaded the page' },
];

// one form: its own boxes and its own button (see tester-form.js)
function fieldsOf(look) { const f = pickForm(look); return f ? { ...f } : { boxes: [], button: null, ticks: [], radios: [], dropdowns: [], reason: 'there is no form on this page' }; }
// each test's made-up email addresses are its own (a site that counts bookings per address must not see an earlier test's)
let runTag = '';
const valueFor = (box, tryId, n) => fitValue(box, tryId, `${n}${runTag}`, { LONG, ACCENTED });
// the lines on the screen after the press that were not there before it
function newText(before, after) { const had = new Set(String(before || '').split('\n').map(x => x.trim()).filter(Boolean)); return String(after || '').split('\n').map(x => x.trim()).filter(x => x && !had.has(x)).join('\n'); }

function createTester({ hands, log = () => {} }) {
  async function rewindTo(save, url, profile, site, scope) {
    const t0 = Date.now(), before = await hands('/status');
    const r = await hands('/rewind', { to: save.id });
    if (!r.ok) throw new Error('rewind refused: ' + r.error);
    let st = null;
    for (let i = 0; i < 120; i++) { await nap(1000); try { st = await hands('/status', undefined, 4000); if (st.boot && st.boot !== before.boot) break; } catch {} }
    if (!st || st.boot === before.boot) throw new Error('her computer did not come back after the rewind');
    const back = await hands('/resume', { url, steps: [], profile, site, scope });
    if (!back.ok) throw new Error('could not reopen the page after the rewind: ' + back.error);
    return { ms: Date.now() - t0, bootBefore: before.boot, bootAfter: st.boot, look: back.look };
  }

  async function doTry(t, n, look) {
    const acts = [], sig = [], bubble = [];
    const act = async a => { let r; try { r = await hands('/act', a); } catch (e) { r = { ok: false, error: e.message }; }
      acts.push({ do: a.kind, label: a.label, text: a.text, ok: r.ok, navigated: r.navigated, changed: r.changed, error: r.error, ms: r.ms }); sig.push(...(r.signals || [])); if (r.bubble?.length) bubble.push(...r.bubble); return r; };
    const before = await hands('/shot', { quality: 90, full: true, places: true }).catch(() => null);   // the screen at the knot, before the try
    const f = fieldsOf(look), { boxes, button } = f;
    const couldnt = why => ({ acts, sig, bubble, look, boxes, button, couldnt: why, jpegBefore: before?.jpeg || null, placesBefore: before?.places || null });
    if (!button || f.card || f.login) return couldnt(f.reason || 'there is no form she can try here');
    // fill: every box by its type; tick boxes that must be ticked (not newsletters); one choice in each set of round
    // buttons; a real choice in each dropdown still showing "Choose…". If any of it fails, the try didn't happen.
    const fill = async only1 => {
      for (const b of only1 ? boxes.slice(0, 1) : boxes) { const v = valueFor(b, t.id, n); if (v == null) continue; const r = await act({ kind: 'type', ref: b.ref, text: v, label: b.label }); if (!r.ok) return `she couldn't fill "${b.label || 'a box'}" (${String(r.error || '').slice(0, 80)})`; }
      if (only1) return null;
      for (const c of f.ticks.filter(c => !c.checked && (c.required || !OPTIONAL_TICK.test(c.label || '')))) { const r = await act({ kind: 'check', ref: c.ref, label: c.label }); if (!r.ok) return `she couldn't tick "${c.label || 'a box'}"`; }
      for (const g of [...new Set(f.radios.map(r => r.group))]) { const set = f.radios.filter(r => r.group === g); if (set.some(r => r.checked)) continue; const r = await act({ kind: 'check', ref: set[0].ref, label: set[0].label }); if (!r.ok) return `she couldn't choose "${set[0].label || 'an option'}"`; }
      for (const d of f.dropdowns.filter(d => PLACEHOLDER.test(d.value || '') && d.options?.length > 1)) { const o = d.options.find(x => !PLACEHOLDER.test(x)); if (!o) continue; const r = await act({ kind: 'select', ref: d.ref, text: o, label: d.label }); if (!r.ok) return `she couldn't choose in "${d.label || 'a dropdown'}"`; }
      return null;
    };
    let r, bad = null;
    if (t.id === 'empty') r = await act({ kind: 'click', ref: button.ref, label: button.label });
    else if (t.id === 'reload') { bad = await fill(true); if (!bad) r = await act({ kind: 'reload' }); }
    else {
      bad = await fill(false);
      if (!bad) r = await act({ kind: t.id === 'twice' ? 'doubleclick' : 'click', ref: button.ref, label: button.label });
      if (!bad && r.ok && t.id === 'twice') { await nap(1500); r = { ok: true, look: (await hands('/look', {})).look }; }
      if (!bad && r.ok && t.id === 'backforward') { await act({ kind: 'back' }); r = await act({ kind: 'forward' }); }
    }
    if (bad) return couldnt(bad);
    if (!r.ok) return couldnt(`she couldn't press "${button.label || 'the button'}" (${String(r.error || '').slice(0, 80)})`);
    const shot = await hands('/shot', { quality: 90, full: true, places: true }).catch(() => null);   // what the screen showed at the end of the try
    return { acts, sig, bubble, look: r.look || look, boxes, button, jpeg: shot?.jpeg || null, jpegBefore: before?.jpeg || null, placesBefore: before?.places || null, placesAfter: shot?.places || null };
  }

  // What the try showed, as facts. Returns a list of problems (each with a key so repeats can be matched).
  function judge(t, out, startLook, n) {
    if (out.couldnt) return { problems: [], facts: { couldnt: out.couldnt } };   // not tried is not a problem
    const text = out.look?.text || '', fresh = newText(startLook?.text, text), problems = [];
    const add = (key, what, severity) => problems.push({ key, what, severity });
    const server = out.sig.filter(s => s.type === 'error answer' && s.status >= 500);
    for (const s of server) add(`5xx:${s.text}`, `The server failed (error ${s.text.split(' ')[0]})`, 1);
    const confirmed = CONFIRM.test(fresh), message = MESSAGE.test(fresh) || out.bubble.length > 0;   // the browser's own "fill in this field" bubble is a message too
    const first = out.boxes?.[0], formGone = !!first && !(out.look?.elements || []).some(e => e.kind === 'text box' && e.label === first.label);
    const movedOn = (out.look?.address && startLook?.address && out.look.address !== startLook.address && !out.sig.some(s => s.type === 'error answer' && s.status >= 400)) || (formGone && !server.length && !message);
    if (t.id === 'normal' && !confirmed && !movedOn && !server.length) {
      if (message) return { problems: [], facts: { couldnt: `the form asked for something her made-up details didn't give it ("${(out.bubble[0]?.message || fresh.split('\n').find(l => MESSAGE.test(l)) || '').slice(0, 100)}")`, fresh: fresh.slice(0, 300) } };
      add('normal-unconfirmed', 'Sending the form the normal way showed no confirmation', 1);
    }
    if (t.id === 'empty') {
      if (confirmed) add('empty-accepted', 'An empty form was accepted', 2);
      else if (!message && !server.length) add('empty-silent', 'Pressing the button with nothing filled in showed no message saying what is missing', 2);
    }
    if (t.id === 'email' && confirmed && !message) add('email-accepted', '"not-an-email" was accepted as an email address', 2);
    // lost accents: only when the site shows the name back changed (a fragment of it, without the accented letters)
    if (t.id === 'accents' && !fresh.includes(ACCENTED) && /ukasiewicz|ngstr/i.test(fresh)) add('accents-lost', `Accented letters were lost: she typed "${ACCENTED}" but the confirmation did not show it`, 3);
    if (t.id === 'twice' && confirmed) { const m = fresh.match(COUNT) || text.match(COUNT); if (m && Number(m[2]) >= 2) add('twice-double', `Pressing twice made ${m[2]} bookings ("${m[0].trim()}")`, 1); }
    if (t.id === 'backforward' && out.sig.some(s => s.type === 'error answer' && s.status >= 500)) add('backforward-error', 'Going back and forward after sending gave an error page', 2);
    for (const s of out.sig.filter(s => s.type === 'script error' || (s.type === 'console error' && !/Failed to load resource/.test(s.text)))) add(`js:${s.text}`, `A script error on the page: ${s.text}`, 3);
    for (const s of out.sig.filter(s => s.type === 'request failed')) add(`req:${s.text}`, `A request failed: ${s.text}`, 3);
    const facts = { confirmed, message, bubble: out.bubble, address: out.look?.address, fresh: fresh.slice(0, 300), signals: out.sig };
    if (t.id === 'reload') { const after = fieldsOf(out.look || startLook).boxes; facts.keptAfterReload = after.length ? !!after[0].value : null; }
    return { problems, facts };
  }

  // url: the form page (already proven to be on the tested site). profile: her browser profile for this test.
  // deadline: a time (ms) after which she stops trying and says which tries she had no time for
  async function run({ url, profile, site, scope, tries = TRIES, repeat = true, label = 'form', deadline = Infinity }) {
    const t0 = Date.now(); runTag = '.' + t0.toString(36).slice(-5);
    const none = why => ({ url, save: null, results: [], rewinds: [], problems: [], notRepeated: [], fine: [], couldnt: tries.map(t => ({ try: t.id, title: t.title, why })), ms: Date.now() - t0 });
    const opened = await hands('/open', { url, profile, site, scope }).catch(e => ({ ok: false, error: e.message }));
    if (!opened.ok) return none(`the form page wouldn't open for her (${String(opened.error).slice(0, 80)})`);
    const save = await hands('/save', { comment: `test-${label}-${Date.now()}` }, 180000).catch(e => ({ ok: false, error: e.message }));
    if (!save.ok) return none(`a fault on her side: she couldn't save her computer (${String(save.error).slice(0, 80)})`);
    log({ type: 'save', id: save.id, ms: save.ms, address: save.look.address });
    const results = [], rewinds = [], couldnt = []; let n = 0, broken = null;
    let look = save.look;
    // one try: a rewind first (except the very first), then the try. A fault on her side ends the tries, said plainly.
    const one = async (t, again) => {
      if (broken) { couldnt.push({ try: t.id, title: t.title, again, why: broken }); return null; }
      if (Date.now() > deadline) { couldnt.push({ try: t.id, title: t.title, again, why: 'the test ran out of time (the site was slow)' }); return null; }
      try {
        if (n > 0) { log({ type: 'rewinding', try: t.id, again }); const rw = await rewindTo(save, url, profile, site, scope); rewinds.push({ before: again ? `${t.id} (again)` : t.id, ...rw, look: undefined }); look = rw.look; log({ type: 'rewind', before: t.id + (again ? ' again' : ''), ms: rw.ms }); }
        log({ type: 'trying', try: t.id, again }); n++; const out = await doTry(t, n, look); const j = judge(t, out, look, n);
        const res = { try: t.id, again, title: t.title, how: t.how, n, acts: out.acts, jpeg: out.jpeg, jpegBefore: out.jpegBefore, placesBefore: out.placesBefore, placesAfter: out.placesAfter, ...j, couldnt: j.facts.couldnt || null };
        results.push(res); if (res.couldnt) couldnt.push({ try: t.id, title: t.title, again, why: res.couldnt });
        log({ type: 'try', try: t.id, title: t.title, again, problems: j.problems.map(p => p.key), couldnt: res.couldnt }); return res;
      } catch (e) { broken = `a fault on her side (${String(e.message).slice(0, 100)})`; couldnt.push({ try: t.id, title: t.title, again, why: broken }); return null; }
    };
    for (const t of tries) await one(t, false);
    // every problem must show again from the same save to count
    const firstSeen = new Map(); for (const r of results) for (const p of r.problems) if (!firstSeen.has(p.key)) firstSeen.set(p.key, { ...p, try: r.try, seen: 1, tries: 1 });
    if (repeat) for (const tryId of [...new Set([...firstSeen.values()].map(p => p.try))]) {
      const t = tries.find(x => x.id === tryId);
      const res = await one(t, true); if (!res || res.couldnt) continue;   // not tried again: it doesn't count (see notRepeated)
      for (const p of firstSeen.values()) if (p.try === tryId) { p.tries++; if (res.problems.some(q => q.key === p.key)) p.seen++; }
    }
    const problems = [...firstSeen.values()].filter(p => p.seen >= 2 || !repeat).sort((a, b) => a.severity - b.severity);
    const notRepeated = [...firstSeen.values()].filter(p => repeat && p.seen < 2);
    const tried = new Set(results.filter(r => !r.again && !r.couldnt).map(r => r.try));
    const fine = tries.filter(t => tried.has(t.id) && ![...firstSeen.values()].some(p => p.try === t.id)).map(t => ({ try: t.id, title: t.title, how: t.how }));
    await hands('/forget', { id: save.id }).catch(() => null);
    return { url, save: { id: save.id, ms: save.ms, address: save.look.address }, results, rewinds, problems, notRepeated, fine, couldnt: couldnt.filter(c => !c.again), ms: Date.now() - t0 };
  }
  return { run, TRIES };
}
module.exports = { createTester, TRIES, CONFIRM, MESSAGE, newText };
