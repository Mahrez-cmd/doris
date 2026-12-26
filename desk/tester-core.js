// The heart of Doris the tester: at a step that matters (a form), save her whole computer once, then try the form
// several ways, rewinding to that same save between tries. A problem only counts if it shows again from the same save.
// A rewind restores HER computer (browser, cookies, what she typed), not the website's own server: anything the
// site stored (a booking, an account) stays stored. Each try therefore uses its own made-up email address.
// Facts only: what was on the screen, error answers, script errors, failed requests. Invented details only.
'use strict';

const nap = ms => new Promise(ok => setTimeout(ok, ms));
const ACCENTED = 'Zoë Ångström-Łukasiewicz';
const LONG = 'Zoë Ångström-Łukasiewicz ' + 'Featherstonehaugh-Ollerenshaw '.repeat(4);
const CONFIRM = /thank you|you're booked|you are booked|booked!|confirmed|success|received|we'll be in touch/i;
const MESSAGE = /please (fill|enter|add|provide)|required|missing|doesn't look right|does not look right|not valid|invalid|is needed/i;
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

function fieldsOf(look) {
  const boxes = look.elements.filter(e => e.kind === 'text box' && !e.secret && !e.search);
  const button = look.elements.filter(e => e.kind === 'button' && !/^\s*(next|previous|prev|more|search|go|find|filter)\s*$/i.test(e.label || '')).find(e => /book|submit|send|sign ?up|register|order|continue|save|reserve|request/i.test(e.label || '')) || look.elements.filter(e => e.kind === 'button').at(-1);
  return { boxes, button };
}
function valueFor(box, tryId, n) {
  const l = (box.label || '').toLowerCase();
  if (/e-?mail/.test(l)) return tryId === 'email' ? 'not-an-email' : `doris.tinselworth+t${n}@example.com`;
  if (/name/.test(l)) return tryId === 'long' ? LONG.trim() : tryId === 'accents' ? ACCENTED : 'Doris Tinselworth';
  if (/phone|mobile|tel/.test(l)) return '07700 900123';
  if (/post ?code|zip/.test(l)) return 'SN0 1WY';
  if (/town|city/.test(l)) return 'Snowbury';
  if (/address/.test(l)) return '12 Holly Lane';
  return tryId === 'long' ? LONG.trim() : 'Testing, testing';
}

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
    const acts = [], sig = []; const act = async a => { const r = await hands('/act', a); acts.push({ do: a.kind, label: a.label, text: a.text, ok: r.ok, navigated: r.navigated, changed: r.changed, error: r.error, ms: r.ms }); sig.push(...(r.signals || [])); return r; };
    const before = await hands('/shot', { quality: 90, full: true, places: true }).catch(() => null);   // the screen at the knot, before the try
    const { boxes, button } = fieldsOf(look);
    if (!button) return { acts, sig, look, note: 'no button found on the form' };
    const fill = async (only1) => { for (const b of only1 ? boxes.slice(0, 1) : boxes) await act({ kind: 'type', ref: b.ref, text: valueFor(b, t.id, n), label: b.label }); };
    let r;
    if (t.id === 'empty') r = await act({ kind: 'click', ref: button.ref, label: button.label });
    else if (t.id === 'reload') { await fill(true); r = await act({ kind: 'reload' }); }
    else {
      await fill(false);
      r = await act({ kind: t.id === 'twice' ? 'doubleclick' : 'click', ref: button.ref, label: button.label });
      if (t.id === 'twice') { await nap(1500); r = { look: (await hands('/look', {})).look }; }
      if (t.id === 'backforward') { await act({ kind: 'back' }); r = await act({ kind: 'forward' }); }
    }
    const shot = await hands('/shot', { quality: 90, full: true, places: true }).catch(() => null);   // what the screen showed at the end of the try
    return { acts, sig, look: r.look || look, boxes, button, jpeg: shot?.jpeg || null, jpegBefore: before?.jpeg || null, placesBefore: before?.places || null, placesAfter: shot?.places || null };
  }

  // What the try showed, as facts. Returns a list of problems (each with a key so repeats can be matched).
  function judge(t, out, startLook, n) {
    const text = out.look?.text || '', problems = [];
    const add = (key, what, severity) => problems.push({ key, what, severity });
    const server = out.sig.filter(s => s.type === 'error answer' && s.status >= 500);
    for (const s of server) add(`5xx:${s.text}`, `The server failed (error ${s.text.split(' ')[0]})`, 1);
    const confirmed = CONFIRM.test(text), message = MESSAGE.test(text);
    const movedOn = out.look?.address && startLook?.address && out.look.address !== startLook.address && !out.sig.some(s => s.type === 'error answer');
    if (t.id === 'normal' && !confirmed && !movedOn && !server.length) add('normal-unconfirmed', 'Sending the form the normal way showed no confirmation', 1);
    if (t.id === 'empty') {
      if (confirmed) add('empty-accepted', 'An empty form was accepted', 2);
      else if (!message) add('empty-silent', 'Pressing the button with nothing filled in showed no message saying what is missing', 2);
    }
    if (t.id === 'email' && confirmed) add('email-accepted', '"not-an-email" was accepted as an email address', 2);
    if (t.id === 'accents' && confirmed && !text.includes(ACCENTED)) add('accents-lost', `Accented letters were lost: she typed "${ACCENTED}" but the confirmation did not show it`, 3);
    if (t.id === 'twice' && confirmed) { const m = text.match(COUNT); if (m && Number(m[2]) >= 2) add('twice-double', `Pressing twice made ${m[2]} bookings ("${m[0].trim()}")`, 1); }
    if (t.id === 'backforward' && out.sig.some(s => s.type === 'error answer')) add('backforward-error', 'Going back and forward after sending gave an error page', 2);
    for (const s of out.sig.filter(s => s.type === 'script error' || (s.type === 'console error' && !/Failed to load resource/.test(s.text)))) add(`js:${s.text}`, `A script error on the page: ${s.text}`, 3);
    for (const s of out.sig.filter(s => s.type === 'request failed')) add(`req:${s.text}`, `A request failed: ${s.text}`, 3);
    const facts = { confirmed, message, address: out.look?.address, firstWords: text.replace(/\s+/g, ' ').slice(0, 220), signals: out.sig };
    if (t.id === 'reload') { const after = fieldsOf(out.look || startLook).boxes; facts.keptAfterReload = after.length ? !!after[0].value : null; }
    return { problems, facts };
  }

  // url: the form page (already proven to be on the tested site). profile: her browser profile for this test.
  async function run({ url, profile, site, scope, tries = TRIES, repeat = true, label = 'form' }) {
    const t0 = Date.now();
    const opened = await hands('/open', { url, profile, site, scope });
    if (!opened.ok) throw new Error('could not open the page: ' + opened.error);
    const save = await hands('/save', { comment: `test-${label}-${Date.now()}` });
    if (!save.ok) throw new Error(save.error);
    log({ type: 'save', id: save.id, ms: save.ms, address: save.look.address });
    const results = [], rewinds = []; let n = 0;
    let look = save.look;
    for (const t of tries) {
      if (n > 0) { const rw = await rewindTo(save, url, profile, site, scope); rewinds.push({ before: t.id, ...rw, look: undefined }); look = rw.look; log({ type: 'rewind', before: t.id, ms: rw.ms }); }
      n++; const out = await doTry(t, n, look); const j = judge(t, out, look, n);
      results.push({ try: t.id, title: t.title, how: t.how, n, acts: out.acts, jpeg: out.jpeg, jpegBefore: out.jpegBefore, placesBefore: out.placesBefore, placesAfter: out.placesAfter, ...j }); log({ type: 'try', try: t.id, title: t.title, problems: j.problems.map(p => p.key) });
    }
    // every problem must show again from the same save to count
    const firstSeen = new Map(); for (const r of results) for (const p of r.problems) if (!firstSeen.has(p.key)) firstSeen.set(p.key, { ...p, try: r.try, seen: 1, tries: 1 });
    if (repeat) for (const tryId of [...new Set([...firstSeen.values()].map(p => p.try))]) {
      const t = tries.find(x => x.id === tryId);
      const rw = await rewindTo(save, url, profile, site, scope); rewinds.push({ before: `${tryId} (again)`, ...rw, look: undefined }); log({ type: 'rewind', before: tryId + ' again', ms: rw.ms });
      n++; const out = await doTry(t, n, rw.look); const j = judge(t, out, rw.look, n);
      results.push({ try: t.id, again: true, title: t.title, how: t.how, n, acts: out.acts, jpeg: out.jpeg, jpegBefore: out.jpegBefore, placesBefore: out.placesBefore, placesAfter: out.placesAfter, ...j }); log({ type: 'try', try: t.id, title: t.title, again: true, problems: j.problems.map(p => p.key) });
      for (const p of firstSeen.values()) if (p.try === tryId) { p.tries++; if (j.problems.some(q => q.key === p.key)) p.seen++; }
    }
    const problems = [...firstSeen.values()].filter(p => p.seen >= 2 || !repeat).sort((a, b) => a.severity - b.severity);
    const notRepeated = [...firstSeen.values()].filter(p => repeat && p.seen < 2);
    const fine = tries.filter(t => !firstSeen.size || ![...firstSeen.values()].some(p => p.try === t.id)).map(t => ({ try: t.id, title: t.title, how: t.how }));
    await hands('/forget', { id: save.id }).catch(() => null);
    return { url, save: { id: save.id, ms: save.ms, address: save.look.address }, results, rewinds, problems, notRepeated, fine, ms: Date.now() - t0 };
  }
  return { run, TRIES };
}
module.exports = { createTester, TRIES };
