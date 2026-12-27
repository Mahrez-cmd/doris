// One morning visit: Doris goes round a site she looks after and compares it with the last time.
// What she does: opens the pages, looks at some at phone size, and presses the form's button with her own browser
// holding the message back. What she never does on a morning: send a form, press anything else, or save and rewind.
// So she knows whether the button does something, and not what the site's server makes of a message once it arrives.
// Everything new is looked at twice, in a fresh browser, before it counts.
//
// The book is what she remembers about one site:
//   { form: path or null, pages: { path: { seen, phone } }, problems: { key: { what, where, page, phone, severity, since, last, state, ... } } }
// state: 'broken', 'mended', or 'full' (seen in a full test, and only a full test can check it).
'use strict';
const { explore, facts } = require('./tester-explore');
const { pickForm, valueFor, OPTIONAL_TICK, PLACEHOLDER } = require('./tester-form');
const { CONFIRM, MESSAGE, newText } = require('./tester-core');

const nap = ms => new Promise(ok => setTimeout(ok, ms));
const EXPLORE_S = Number(process.env.DORIS_EXPLORE_S || 180);
const THINK = Number(process.env.DORIS_THINK_MS || 1500);   // how long a page may take to send after a press
const LONG = 'Doris Tinselworth', ACCENTED = LONG;   // the normal way only: no awkward names on a morning

// The same trouble has the same key tomorrow, even if the site gave its files new names overnight or a script error
// carries a number that changes. Keys that end in a page's path are left alone.
const steady = k => /^(js|req|sub):/.test(k) ? String(k).replace(/([-.])[A-Za-z0-9_]{8,}(?=\.\w{1,5}\b)/g, '$1#').replace(/\b[0-9a-f]{8,}\b/gi, '#').replace(/\d+/g, (d, i, all) => /^(req|sub):/.test(k) && i < 8 ? d : '#') : k;
// Small things never make her write on their own: they wait for the next letter.
const isSmall = key => /^(label|nameless|phone-tiny|slow):/.test(key);

function createMorningVisit({ hands, log = () => {} }) {
  // Fill in the form the normal way and press its button, with the message held back by her own browser.
  // Returns { tried, path, works, problem, why, label, before, after }: tried false means she couldn't tell, and why.
  async function pressHeld({ url, path, site, scope, expected }) {
    const no = (why, x = {}) => ({ tried: false, path, why, ...x });
    try {
      const o = await hands('/hold-open', { url, site, scope });
      if (!o.ok) return no(`the form page wouldn't open for her (${String(o.error).slice(0, 80)})`);
      if (o.status >= 400) return no(`the form page answered ${o.status}`);
      const start = o.look, f = pickForm(start);
      const shot = async () => (await hands('/shot', { quality: 80, full: true }).catch(() => null))?.jpeg || null;
      if (!f || !f.button) {
        if (f && (f.card || f.login)) return no(f.reason);
        const label = expected?.label;
        // she pressed a button here before, so its absence is news; on a first look it only means there's no form
        return expected?.worked ? { tried: true, path, works: false, label, before: null, after: await shot(), problem: { key: `form-gone:${path}`, severity: 1, what: f ? `The form is there, but not the button that sends it${label ? ` ("${label}")` : ''}, or it can't be pressed` : 'The form that was here has gone', repeat: `Open ${path} and look for the form` } } : no('there is no form she can try here');
      }
      if (f.card || f.login) return no(f.reason);
      const label = f.button.label || 'the button';
      const h = await hands('/hold', {});
      if (!h.ok) return no('a fault on her side: she could not hold the message back', { mine: true });
      if (!h.held) return no('the page keeps a line open that she can\'t hold back, so she didn\'t press');   // pressing could let something out
      const act = a => hands('/act', a);
      let n = 0, r;
      for (const b of f.boxes) { const v = valueFor(b, 'normal', `m${++n}`, { LONG, ACCENTED }); if (v == null) continue; r = await act({ kind: 'type', ref: b.ref, text: v }); if (!r.ok) return no(`she couldn't fill in "${b.label || 'a box'}"`); }
      for (const c of f.ticks.filter(c => !c.checked && (c.required || !OPTIONAL_TICK.test(c.label || '')))) { r = await act({ kind: 'check', ref: c.ref }); if (!r.ok) return no(`she couldn't tick "${c.label || 'a box'}"`); }
      for (const g of [...new Set(f.radios.map(x => x.group))]) { const set = f.radios.filter(x => x.group === g); if (set.some(x => x.checked)) continue; r = await act({ kind: 'check', ref: set[0].ref }); if (!r.ok) return no(`she couldn't choose "${set[0].label || 'an option'}"`); }
      for (const d of f.dropdowns.filter(d => PLACEHOLDER.test(d.value || '') && d.options?.length > 1)) { const op = d.options.find(x => !PLACEHOLDER.test(x)); if (!op) continue; r = await act({ kind: 'select', ref: d.ref, text: op }); if (!r.ok) return no(`she couldn't choose in "${d.label || 'a dropdown'}"`); }
      // filling it in may have changed the page (a button that wakes up when the boxes are full): find the button again
      const filled = (await hands('/look', {})).look, again = pickForm(filled), button = again?.button;
      if (!button) return no(`the "${label}" button couldn't be found once the form was filled in`);
      const already = (await hands('/held', {})).items.length, before = await shot();
      r = await act({ kind: 'click', ref: button.ref });
      if (!r.ok) return no(`she couldn't press "${label}" (${String(r.error || '').slice(0, 80)})`);
      let items = (await hands('/held', {})).items.slice(already);
      if (!items.some(i => !i.counter)) { await nap(THINK); items = (await hands('/held', {})).items.slice(already); }   // some pages think for a moment first
      const sent = items.filter(i => !i.counter), after = await shot(), ok = (why, x = {}) => ({ tried: true, path, label, works: true, why, sent: sent.length, before, after, problem: null, ...x });
      log({ type: 'press', path, label, held: sent.length });
      if (sent.length) return ok('it tried to send, and her browser held the message back');
      const fresh = newText(filled.text, r.look?.text), asked = (r.bubble || []).length || MESSAGE.test(fresh);
      if (r.navigated || CONFIRM.test(fresh)) return ok('the page moved on');
      if (asked) return no(`the form asked for something her made-up details didn't give it ("${String(r.bubble?.[0]?.message || fresh.split('\n').find(l => MESSAGE.test(l)) || '').slice(0, 100)}")`);
      const failed = [...new Set((r.signals || []).filter(s => s.type === 'script error').map(s => s.text))][0];
      if (r.changed && fresh && !failed) return ok('something new came up on the page');
      return { tried: true, path, label, works: false, before, after, script: failed || null, problem: { key: `press-dead:${path}`, severity: 1, repeat: `Open ${path}, fill in the form and press "${label}"`,
        what: `Pressing "${label}" does nothing: her browser had nothing to send, and nothing changed on the screen${failed ? `. The page's own script failed: ${failed}` : ''}` } };
    } catch (e) { return no(`a fault on her side (${String(e.message).slice(0, 100)})`, { mine: true }); }
    finally { await hands('/hold-close', {}).catch(() => null); }
  }

  // book: what she remembers. Returns what she saw today, as facts; compare() turns that into news.
  async function visit({ start, profile, site, scope = '', book }) {
    const t0 = Date.now(), here = p => new URL(p, start).href;
    const known = Object.values(book.problems || {}).filter(p => p.state === 'broken');
    const also = [...new Set([book.form, ...known.map(p => p.page)].filter(Boolean))].slice(0, 5).map(here);
    const phoneAlso = Object.entries(book.pages || {}).filter(([, v]) => v.phone).map(([p]) => p);
    const ex = await explore({ hands, start, profile, site, scope, also, phoneAlso, road: false, log, until: t0 + EXPLORE_S * 1000 });
    if (ex.botCheck) return { turnedAway: ex.botCheck, ms: Date.now() - t0 };
    if (!ex.pages.length || ex.pages.every(p => p.mine)) throw new Error("her own browser wouldn't work");
    // a missing page that nothing links to any more was taken down on purpose: not a dead link
    const goneNow = ex.pages.filter(p => p.status === 404 || p.status === 410).filter(p => !ex.linksFrom[p.url] && p.url !== new URL(start).href).map(p => p.path);
    const seen = facts(ex).filter(f => !goneNow.includes(f.page)).map(f => ({ ...f, key: steady(f.key) }));
    const picOf = Object.fromEntries(ex.pages.filter(p => p.jpeg).map(p => [p.path, p.jpeg])), phonePic = Object.fromEntries(ex.phone.map(p => [p.path, p.jpeg]));

    const formPage = ex.pages.find(p => p.path === book.form && p.status < 400) || ex.pages.find(p => p.form && p.status < 400);
    let press = null; const askPress = () => pressHeld({ url: formPage.url, path: formPage.path, site, scope, expected: formPage.path === book.form ? { worked: !!book.pressed, label: book.button } : null });
    if (formPage) { press = await askPress(); if (press.problem) seen.push({ ...press.problem, where: formPage.path, page: formPage.path, phone: false, press: true }); }

    // anything new: once more, in a fresh browser, before it counts
    const fresh = seen.filter(s => book.problems?.[s.key]?.state !== 'broken');
    const once = [], twice = new Set();
    if (fresh.length) {
      log({ type: 'twice', keys: fresh.map(f => f.key) });
      const spots = new Map(); for (const f of fresh.filter(f => !f.press)) { const s = spots.get(f.page) || { phone: false }; s.phone = s.phone || f.phone; spots.set(f.page, s); }
      for (const [p, s] of spots) {
        const e2 = await explore({ hands, start: here(p), profile: profile + '-b', site, scope, maxPages: 1, phonePages: s.phone ? 1 : 0, road: false }).catch(() => null);
        if (e2 && !e2.botCheck) for (const f of facts(e2)) twice.add(steady(f.key));
      }
      const pressed = fresh.find(f => f.press); if (pressed) { const p2 = await askPress(); if (p2.problem) twice.add(p2.problem.key); }
      for (const f of fresh) if (!twice.has(f.key)) once.push(f);
    }
    await hands('/close', { forget: profile }).catch(() => null); await hands('/close', { forget: profile + '-b' }).catch(() => null);
    return { ms: Date.now() - t0, pages: ex.pages.map(p => ({ path: p.path, status: p.status, ms: p.ms, mine: p.mine || undefined })), phoneSeen: ex.phone.map(p => p.path), stopped: ex.stopped || null, gone: goneNow,
      seen: seen.filter(s => !once.includes(s)).map(({ picture, ...s }) => ({ ...s, seen: twice.has(s.key) ? 2 : 1, tries: twice.has(s.key) ? 2 : 1 })), once: once.map(o => ({ key: o.key, what: o.what, where: o.where })),
      press: press && { tried: press.tried, path: press.path, works: press.works ?? null, why: press.why || null, label: press.label || null, sent: press.sent || 0 },
      form: formPage?.path || null, pictures: { pages: picOf, phone: phonePic, press: press?.after || null } };
  }
  return { visit, pressHeld };
}

const days = (a, b) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
// Today against the book. Changes nothing itself: returns the news and the book as it stands afterwards.
// Mended only if she really looked again today. What she couldn't get to stays as it was.
function compare(book, v, at) {
  const next = JSON.parse(JSON.stringify(book)); next.pages ||= {}; next.problems ||= {};
  const opened = new Set(v.pages.filter(p => p.status && p.status < 400 && !p.mine).map(p => p.path)), answered = new Set(v.pages.filter(p => p.status && !p.mine).map(p => p.path)), phoned = new Set(v.phoneSeen);
  const today = new Map(v.seen.map(s => [s.key, s])), out = { fresh: [], small: [], mended: [], still: [], unseen: [], full: [], once: v.once };
  const out404 = new Set(v.seen.filter(s => /^(dead|5xx|open):/.test(s.key)).map(s => s.page));
  const looked = p => p.press ? !!v.press?.tried && v.press.path === p.page : p.key.startsWith('dead:') || p.key.startsWith('open:') || /^5xx:\//.test(p.key) ? answered.has(p.page) : p.phone ? phoned.has(p.page) : opened.has(p.page);
  for (const [key, p] of Object.entries(next.problems)) {
    if (p.state !== 'broken') { if (p.state === 'full') out.full.push(p); continue; }
    const now = today.get(key);
    if (now) { p.last = at; p.what = now.what; if (!p.left) out.still.push(p); }
    else if (v.gone.includes(p.page)) { p.state = 'mended'; p.mended = at; p.gone = true; }   // the page was taken down: nothing left to mend, and nothing to say
    else if (looked(p)) { p.state = 'mended'; p.mended = at; if (!p.left) out.mended.push(p); }
    else if (!p.left && !out404.has(p.page)) out.unseen.push(p);   // a page that is itself broken today is said once, not again for each thing on it
  }
  for (const s of v.seen) {
    const was = next.problems[s.key]; if (was?.state === 'broken') continue;
    const pg = book.pages?.[s.page], lastFine = s.press ? book.pressedAt || pg?.seen : s.phone ? pg?.phone : pg?.seen;
    const p = { key: s.key, what: s.what, where: s.where, page: s.page, phone: !!s.phone, press: !!s.press, severity: s.severity, repeat: s.repeat, since: at, last: at, state: 'broken', seen: s.seen, tries: s.tries,
      lastFine: was?.state === 'mended' ? was.mended : lastFine || null, again: was?.state === 'mended' && !was.gone, mendedBefore: was?.state === 'mended' ? was.mended : null, left: was?.left || false };
    next.problems[s.key] = p;
    if (p.left) continue;
    (isSmall(s.key) ? out.small : out.fresh).push(p);
  }
  for (const p of opened) next.pages[p] = { ...next.pages[p], seen: at };
  for (const p of phoned) next.pages[p] = { ...next.pages[p], phone: at };
  if (v.form && (!next.form || !next.pressed)) next.form = v.form;
  if (v.press?.tried && v.press.works) { next.form = v.press.path; next.pressed = true; next.button = v.press.label; next.pressedAt = at; }
  out.fresh.sort((a, b) => a.severity - b.severity);
  return { news: out, book: next };
}
module.exports = { createMorningVisit, compare, steady, isSmall, days };
