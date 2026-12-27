// Doris looks after a site: she goes round it every morning by herself, remembers how it was, and writes to its owner
// only when something new breaks. One site for each visitor, only after a finished test of a site they proved is theirs,
// and their code has to stay on it. The visits are rounds started by a Sprites automation (desk/round.js).
//
// A letter: something that worked is broken, the site doesn't answer, a robot check turns her away, her code has gone.
// A quiet line in the diary and no letter: all well, something mended, small things, or a fault of her own.
//
// She also looks after one site of ours, a copy of Snip & Style (the "house" site), so anyone can read a real diary,
// and anyone can break something on it with one press and send her round.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { createMorningVisit, compare, steady } = require('./morning-visit');
const letter = require('./letter');
const safety = require('./tester-safety');
const memory = require('./memory');
const { BREAKS, FIXES } = require('../site/booking');

const nap = ms => new Promise(ok => setTimeout(ok, ms));
const HOUR = 36e5, DAY = 24 * HOUR;
// what each break should make her say, to tell a judge honestly whether she found it
const FINDS = { button: /^press-dead:/, prices: /^(dead|5xx|open):/, hours: /^phone-(sideways|cut):/ };

// look: { proven, get } is how her front desk checks the code and the front page (replaced in the tests)
function create({ DATA, say, hands, visitor, saveVisitor, enqueue, addRound, booking, knocker, SHOP_INTERNAL, model, look = { proven: safety.proven, get: safety.safeGet }, secret }) {
  const LIM = { sites: Number(process.env.DORIS_CARE_SITES || 8), handAll: Number(process.env.DORIS_BY_HAND || 40), handEach: Number(process.env.DORIS_BY_HAND_EACH || 5), quietDays: Number(process.env.DORIS_QUIET_DAYS || 14), noCode: 3 };
  const AT = Number(process.env.DORIS_MORNING_HOUR || 5);           // UTC, the same hour as the automation
  const WAIT = Number(process.env.DORIS_DOOR_WAIT_MS || 30000);     // between her three tries at a site that doesn't answer
  const DIR = path.join(DATA, 'care'), PICS = path.join(DIR, 'pics'), LAST = path.join(DIR, 'last'); for (const d of [DIR, PICS, LAST]) fs.mkdirSync(d, { recursive: true });
  const jread = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }, jwrite = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 1)); fs.renameSync(f + '.tmp', f); };
  const iso = () => new Date().toISOString(), today = () => iso().slice(0, 10);
  const M = createMorningVisit({ hands, log: e => step(e) });

  // ---------- what she keeps for each site ----------
  const all = new Map(); for (const f of fs.readdirSync(DIR)) if (/^[a-f0-9]{16}\.json$|^house\.json$/.test(f)) { const c = jread(path.join(DIR, f), null); if (c) all.set(c.vid, c); }
  const keep = c => jwrite(path.join(DIR, c.vid + '.json'), c);
  const care = vid => all.get(vid) || null, owners = () => [...all.values()].filter(c => !c.house && c.on);
  let house = all.get('house');
  if (!house) { house = { vid: 'house', house: true, on: true, key: crypto.randomBytes(5).toString('hex'), since: iso(), mornings: 0, book: {}, days: [], letters: [], small: [], away: null }; all.set('house', house); keep(house); }
  house.start = `${SHOP_INTERNAL}/s/${house.key}/`; house.scope = `/s/${house.key}`; house.site = null; house.host = 'Snip & Style';
  // two of the planted problems stay on the house site, so there is always something she knows and doesn't go on about
  function setHouse(broke) { const s = booking.exists(house.key) ? booking.load(house.key) : { bookings: [] }; s.fixes = Object.fromEntries(Object.keys(FIXES).map(f => [f, !['script', 'accents'].includes(f)])); s.broke = broke ? { [broke]: true } : {}; booking.store(house.key, s); }
  setHouse(null);   // also after a restart in the middle of a judge's press

  const nameOf = c => c.house ? 'Snip & Style' : /^\/s\/[a-f0-9]{10}$/.test(c.scope || '') && booking.exists(c.scope.slice(3)) ? 'Snip & Style (your copy)' : c.site + (c.scope || '');
  // texts as the owner knows them: no private address, and paths inside the part of the site she looks after
  const showFor = c => s => { let t = String(s ?? '').split(SHOP_INTERNAL).join(''); if (c.scope) t = t.split(c.scope).join(''); return t === '' ? '/' : t; };
  const nextRound = () => { const d = new Date(); d.setUTCHours(AT, 0, 0, 0); if (d <= new Date()) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString(); };

  // ---------- pictures: the last time each page was fine, and the ones in a letter ----------
  const lastPic = (c, p, phone) => path.join(LAST, c.vid, crypto.createHash('sha1').update(`${p}|${phone ? 'phone' : 'desk'}`).digest('hex').slice(0, 16) + '.jpg');
  function putPic(f, data) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); }
  function letterPics(c, L, fresh, v) {
    L.news.forEach((n, i) => {
      const p = fresh[i], now = p.press ? v.pictures.press : (p.phone ? v.pictures.phone : v.pictures.pages)[p.page], was = lastPic(c, p.page, p.phone), url = k => `/api/care/pic/${L.id}/${i + 1}-${k}.jpg`;
      if (now) { putPic(path.join(PICS, L.id, `${i + 1}-now.jpg`), Buffer.from(now, 'base64')); n.now = url('now'); }
      if (!p.press && fs.existsSync(was)) { fs.mkdirSync(path.join(PICS, L.id), { recursive: true }); fs.copyFileSync(was, path.join(PICS, L.id, `${i + 1}-before.jpg`)); n.before = url('before'); }
      if (p.press) { n.then = c.book.pressed ? 'Last time, the button sent its message and her browser held it back.' : null; n.today = 'This time there was nothing to hold back: the button sent nothing.'; }
    });
  }
  function keepFine(c, v) {   // only pages with nothing serious wrong: "before" always means "when it was fine"
    const bad = new Set(Object.values(c.book.problems || {}).filter(p => p.state === 'broken' && p.severity < 3).map(p => `${p.page}|${p.phone ? 1 : 0}`));
    for (const phone of [0, 1]) for (const [p, jpeg] of Object.entries(phone ? v.pictures.phone : v.pictures.pages)) { const st = v.pages.find(x => x.path === p)?.status; if (jpeg && st < 400 && !bad.has(`${p}|${phone}`)) putPic(lastPic(c, p, phone), Buffer.from(jpeg, 'base64')); }
  }
  const dropPics = id => fs.rmSync(path.join(PICS, id), { recursive: true, force: true });

  // ---------- handing a site over, and taking it back ----------
  // What a full test found becomes the first page of her book. Things only a full test can check are marked as such.
  function bookFrom(rec) {
    const r = rec.result, at = r.at, b = { form: r.form?.path || null, pages: {}, problems: {} };
    for (const p of r.pages) if (p.status && p.status < 400 && !p.mine) b.pages[p.path] = { seen: at };
    for (const p of r.phoneSeen || []) b.pages[p] = { ...b.pages[p], phone: at };
    const normal = r.form?.results?.find(x => x.try === 'normal' && !x.couldnt && !x.problems.some(p => p.key === 'normal-unconfirmed'));
    if (normal) { b.pressed = true; b.pressedAt = at; b.button = normal.acts?.filter(a => a.do === 'click').at(-1)?.label || null; }
    const items = rec.verdicts || r.problems.map(p => ({ ...p, now: 'still there' }));
    for (const p of items) {
      const kind = String(p.key).split(':')[0], own = /^(open|5xx|dead|slow|label|nameless|phone-sideways|phone-cut|phone-tiny)$/.test(kind) && !p.fromSave;
      const full = p.fromSave && !/^(js|req)$/.test(kind), pages = own ? (p.opened?.length ? p.opened : [p.page]).filter(Boolean) : [p.fromSave ? p.where : p.page || p.where];
      for (const pg of pages) { const key = own ? `${kind}:${pg}` : steady(p.key); b.problems[key] = { key, what: p.what, where: own && kind !== 'dead' ? pg : p.where, page: pg, phone: !!p.phone, press: false, severity: p.severity, repeat: p.repeat, since: at, last: at, seen: p.seen, tries: p.tries, try: full ? p.try : undefined, state: p.now === 'fixed' ? 'mended' : full ? 'full' : 'broken', mended: p.now === 'fixed' ? at : undefined }; }
    }
    return b;
  }
  const testRec = id => id ? jread(path.join(DATA, 'tests', id + '.json'), null) : null;
  const newest = v => testRec(v.lastRecheck) || testRec(v.lastTest);
  function seedPics(c, id) {   // the test's own pictures are "yesterday" for the first morning
    const d = path.join(DATA, 'tests', id), j = jread(path.join(d, 'pictures.json'), null); if (!j) return;
    for (const [list, phone] of [[j.pages, 0], [j.phone, 1]]) for (const p of list || []) { const real = Object.keys(c.book.pages).find(k => showFor(c)(k) === showFor(c)(p.path)); const bad = Object.values(c.book.problems).some(x => x.state === 'broken' && x.severity < 3 && x.page === real && !!x.phone === !!phone); if (real && !bad && !(p.status >= 400)) try { putPic(lastPic(c, real, phone), fs.readFileSync(path.join(d, p.file))); } catch {} }
  }
  async function take(vid) {
    const v = visitor(vid), rec = newest(v), had = care(vid), no = (reason, words) => { say(vid, 'desk', words); return { ok: false, reason }; };
    if (had?.on) return no('already', `Doris already looks after ${nameOf(had)}. She can look after one site for each person.`);
    if (!rec?.site || safety.PRACTICE.includes(rec.site)) return no('no test', 'Doris looks after a site once she has tested it. Send her a link to your own site first.');
    if (owners().length >= LIM.sites) return no('full', "Doris has as many sites as she can manage just now. Please try again in a day or two.");
    const p = await look.proven({ url: rec.start, visitor: vid, secret }).catch(e => ({ ok: false, reason: e.message }));
    if (!p.ok) return no('no code', `Doris can't take it on: ${p.reason}. Her code has to stay on the site, so she knows it's still yours.`);
    const same = had && had.start === rec.start, c = { vid, id: same ? had.id : crypto.randomBytes(4).toString('hex'), token: had?.token || crypto.randomBytes(24).toString('hex'), on: true, stopped: null, start: rec.start, site: rec.site, scope: rec.scope || '', host: rec.host, since: iso(), lastCame: iso(), mornings: same ? had.mornings : 0, away: null, noCode: 0, book: null, days: same ? had.days : [], letters: same ? had.letters : [], small: [], seenAt: had?.seenAt || null };
    const fromTest = bookFrom(rec); c.fromTest = rec.id;
    // the same site again: what she remembers from her mornings stays, unless a newer test has been done since
    c.book = same && had.days.length && had.days[0].at > rec.result.at ? had.book : fromTest;
    if (same) for (const [k, p] of Object.entries(had.book?.problems || {})) { if (p.left && c.book.problems[k]) c.book.problems[k].left = true; if (p.state === 'mended' && !c.book.problems[k]) c.book.problems[k] = p; }
    all.set(vid, c); keep(c); if (c.book === fromTest) seedPics(c, rec.kind === 'recheck' && fs.existsSync(path.join(DATA, 'tests', rec.id)) ? rec.id : rec.recheckOf || rec.id);
    const n = (rec.verdicts || rec.result.problems).filter(p => p.now !== 'fixed').length;
    say(vid, 'doris', `Right you are. I'll pop round ${nameOf(c)} every morning. ${n ? `I've written down the ${n === 1 ? 'one thing' : `${n} things`} I already know about, so I won't go on about ${n === 1 ? 'it' : 'them'}.` : "It was clean when I left it, so I'll know if that changes."} If something new breaks, I'll write. If all's well, I'll leave you be.`, { speak: true });
    say(vid, 'desk', "On these visits she opens your pages and presses the form's button, but holds the message back, so nothing is left on your site. Keep her code on it. Stop her any time.");
    return { ok: true };
  }
  // A new full test of the site she looks after: her book takes over what it found. What she already knew keeps its date.
  function tested(vid, rec) {
    const c = care(vid); if (!c || c.start !== rec.start || rec.result.botCheck) return;
    const b = bookFrom(rec), was = c.book || {}, tried = new Set((rec.result.form?.results || []).filter(x => !x.couldnt).map(x => x.try));
    for (const [k, p] of Object.entries(b.problems)) { const o = was.problems?.[k]; if (o) { p.left = o.left; if (o.state === p.state) p.since = o.since; } }
    for (const [k, o] of Object.entries(was.problems || {})) if (!b.problems[k]) b.problems[k] = o.press && tried.has('normal') && b.pressed ? { ...o, state: 'mended', mended: rec.result.at } : o.state === 'full' && tried.has(o.try) ? { ...o, state: 'mended', mended: rec.result.at } : o;
    b.pages = { ...was.pages, ...b.pages }; b.form ||= was.form; if (!b.pressed && was.pressed) Object.assign(b, { pressed: true, pressedAt: was.pressedAt, button: was.button });
    c.book = b; c.fromTest = rec.id; keep(c);
  }
  function stop(vid, forget) {
    const c = care(vid); if (!c || c.house) return { ok: false, reason: 'not looking after a site' };
    if (forget) { all.delete(vid); c.on = false; for (const l of c.letters) dropPics(l.id); fs.rmSync(path.join(LAST, vid), { recursive: true, force: true }); fs.rmSync(path.join(DIR, vid + '.json'), { force: true }); knocker.off(vid); const v = visitor(vid); v.messages = v.messages.filter(m => !m.letter || m.demo); saveVisitor(v); say(vid, 'doris', "That's that, then. I've stopped coming and torn up my notes on your site."); return { ok: true }; }
    if (c.on) { c.on = false; c.stopped = 'you'; keep(c); say(vid, 'doris', "Right you are. I'll stop coming. Your diary stays here if you want me back."); }
    return { ok: true };
  }
  function leave(vid, key, on) { const c = care(vid), p = c?.book?.problems?.[key]; if (!p) return { ok: false, reason: "she doesn't know that one" }; p.left = !!on; keep(c); return { ok: true, left: p.left }; }

  // ---------- by hand: "go round now", and the judge's press ----------
  const dayFile = path.join(DATA, 'days.json');
  const hand = vid => { const d = jread(dayFile, {}); return { all: d[`rounds ${today()}`] || 0, mine: d[`rounds ${today()} ${vid}`] || 0 }; };
  const handLeft = vid => { const u = hand(vid); return Math.max(0, Math.min(LIM.handAll - u.all, LIM.handEach - u.mine)); };
  const countHand = vid => { const d = jread(dayFile, {}), a = `rounds ${today()}`, m = `${a} ${vid}`; d[a] = (d[a] || 0) + 1; d[m] = (d[m] || 0) + 1; jwrite(dayFile, d); };
  function go(vid) {
    const c = care(vid); if (!c?.on) { say(vid, 'desk', "Doris isn't looking after a site for you yet."); return { ok: false, reason: 'not looking after a site' }; }
    if (!handLeft(vid)) { say(vid, 'desk', "That's all the visits by hand for today. She'll still go round in the morning."); return { ok: false, reason: 'limit' }; }
    return { ok: enqueue({ kind: 'morning', vid, how: 'hand' }) === true };
  }
  const demos = new Map(), demoFile = vid => path.join(DIR, `demo-${vid}.json`);
  const demoOf = vid => { if (!demos.has(vid)) demos.set(vid, jread(demoFile(vid), null)); return demos.get(vid); };
  const keepDemo = (vid, d) => { demos.set(vid, d); jwrite(demoFile(vid), d); };
  function demo(vid, what) {
    if (!handLeft(vid)) { say(vid, 'desk', "That's all the hand-started visits for today. Her diary on Snip & Style is still here to read."); return { ok: false, reason: 'limit' }; }
    const id = Object.hasOwn(BREAKS, String(what)) ? what : Object.keys(BREAKS)[crypto.randomInt(Object.keys(BREAKS).length)], was = demoOf(vid);
    if (was && !was.done) return { ok: false, reason: 'already on it' };
    const d = { id: 'd-' + crypto.randomBytes(4).toString('hex'), at: iso(), stage: 'waiting', done: false, broke: { id, name: BREAKS[id] }, comparedWith: house.days.find(x => !['my fault'].includes(x.mood))?.at || null, steps: [], letter: null, found: null, seconds: null };
    keepDemo(vid, d);
    if (enqueue({ kind: 'morning', vid, demo: d.id }) !== true) { keepDemo(vid, was || null); return { ok: false, reason: 'busy' }; }
    if (was?.letter) dropPics(was.letter.id); return { ok: true, id: d.id };
  }
  // her steps, in plain words, for the person watching
  let watching = null;   // { vid, d, show }
  function step(e) {
    if (!watching) return; const { d, show, vid } = watching, add = text => { d.steps.push({ at: iso(), text }); keepDemo(vid, d); };
    if (e.type === 'page') add(`She's on ${show(e.path) === '/' ? 'the front page' : show(e.path)}${e.status >= 400 ? `: it answers ${e.status}` : ''}.`);
    if (e.type === 'phone') add(`She's looking at ${show(e.path) === '/' ? 'the front page' : show(e.path)} on a phone.`);
    if (e.type === 'press') add(e.held ? `She filled in the form, pressed "${e.label}" and held the message back.` : `She filled in the form and pressed "${e.label}". Nothing happened.`);
    if (e.type === 'twice') { d.stage = 'twice'; add("Something's new. She's looking again, to be sure."); }
  }

  // ---------- one visit ----------
  let nowAt = null;
  // Before she goes in: is it still theirs, and is it up? Only the front page and the code file are asked for.
  async function door(c) {
    const url = new URL(c.start).origin + (c.scope || '') + '/'; let home = null, tries = 0;
    for (; tries < 3; ) {
      if (tries) await nap(WAIT); tries++;
      const p = await look.proven({ url: c.start, visitor: c.vid, secret }).catch(e => ({ ok: false, reason: e.message })); if (p.ok) return { ok: true };
      home = await look.get(url).catch(e => ({ ok: false, reason: e.message }));
    }
    const code = safety.codeFor(secret, c.vid, c.site, c.scope || '');
    if (home.ok && [403, 429, 503].includes(home.status) && /just a moment|verify you are human|checking your browser|attention required|captcha/i.test(String(home.text).slice(0, 5000))) return { kind: 'turned away', x: { tries } };
    if (!home.ok || home.status >= 400) return { kind: 'down', x: { tries, status: home.ok ? home.status : null } };
    return { kind: 'no code', x: { tries, code } };
  }
  // the visit itself, against the book; nothing is written down here
  async function round(c, profile) { const v = await M.visit({ start: c.start, profile, site: c.site, scope: c.scope || '', book: c.book || {} }); return v; }

  async function deliver(vid, L, extra = {}) {
    say(vid, 'doris', `${L.hello} ${L.headline}.`, { speak: true, letter: L.id, ...extra });
    say(vid, 'doris', L.text.split('\n').slice(1).join('\n'), { letter: L.id, ...(L.ask ? { ask: 'full' } : {}), ...extra });
    await knocker.knock(vid, { title: `Doris: ${L.headline}`, body: `${L.site}. My letter is on your page.`, open: '/#letter' }).catch(() => null);
  }
  const letterId = () => 'l-' + crypto.randomBytes(8).toString('hex');

  async function morning(job) {
    const c = care(job.vid), byHand = job.how === 'hand'; if (!c?.on) return;
    if (!byHand && c.lastRound === today() && !job.again) return;
    const at = iso(), t0 = Date.now(), vid = c.vid, alive = () => c.on && all.get(vid) === c;   // they may stop her while she's there
    const diary = (mood, line, L = null) => { c.days.unshift({ at, mood, line, letter: L?.id || null, seconds: Math.round((Date.now() - t0) / 1000), byHand, late: job.how === 'late' && mood !== 'first' }); for (const l of c.letters.splice(20)) dropPics(l.id); c.days = c.days.slice(0, 60); };
    const post = async L => { c.letters.unshift(L); keep(c); if (!c.house) await deliver(vid, L); };
    if (byHand) { countHand(vid); say(vid, 'doris', `Just popping round to ${nameOf(c)}.`); }
    if (!c.house && !byHand && Date.now() - Date.parse(c.lastCame) > LIM.quietDays * DAY) { c.on = false; c.stopped = 'quiet'; const L = letter.away({ id: letterId(), at, site: nameOf(c), kind: 'goodbye quiet', x: { mornings: c.mornings } }); return post(L); }
    nowAt = vid;
    try {
      let v = null, away = null;
      try { if (!c.house) { const d = await door(c); if (!d.ok) away = d; } if (!away) { v = await round(c, `morning-${c.id || 'house'}-${Date.now().toString(36)}`); if (v.turnedAway) away = { kind: 'turned away', x: {} }; } }
      catch (e) {   // hers, not theirs: nothing is claimed and nothing is forgotten
        console.error('morning visit:', e.message); if (!alive()) return;
        if (!byHand && !job.again) { addRound({ ...job, again: true }); return; }   // once more after the others
        if (!byHand) { c.lastRound = today(); c.mornings++; } diary('my fault', letter.line({ mood: 'my fault' })); keep(c); if (byHand) say(vid, 'doris', letter.line({ mood: 'my fault' })); return;
      }
      if (!alive()) return;
      if (!byHand) { c.lastRound = today(); c.mornings++; }
      if (away) {
        const again = c.away === away.kind; c.away = away.kind; if (away.kind === 'no code' && !byHand) c.noCode = (c.noCode || 0) + 1;
        let L = again ? null : letter.away({ id: letterId(), at, site: nameOf(c), kind: away.kind, byHand, x: away.x });
        if (away.kind === 'no code' && c.noCode >= LIM.noCode) { c.on = false; c.stopped = 'code'; L = letter.away({ id: letterId(), at, site: nameOf(c), kind: 'goodbye code' }); }
        diary(away.kind, letter.line({ mood: away.kind, x: { ...away.x, again } }), L); if (L) await post(L); else { keep(c); if (byHand) say(vid, 'doris', c.days[0].line); } return;
      }
      const first = !Object.keys(c.book?.pages || {}).length, { news, book } = compare(c.book || {}, v, at), show = showFor(c), back = c.away === 'down', noPress = !!c.book?.pressed && !v.press?.tried && !v.gone.includes(c.book.form);   // she pressed it before and couldn't today: said, not hidden
      const old = c.book; c.away = null; c.noCode = 0;
      if (first || !news.fresh.length) {
        const mood = first ? 'first' : news.mended.length ? 'mended' : 'well'; c.book = book; keepFine(c, v); if (!first) c.small = [...(c.small || []), ...news.small].slice(-10);
        diary(mood, letter.line({ mood, news, first, show, x: { back, noPress } })); keep(c); if (byHand) say(vid, 'doris', `I've been round ${nameOf(c)}. ${c.days[0].line}`, { speak: true }); return;
      }
      news.small = [...(c.small || []).filter(p => book.problems[p.key]?.state === 'broken' && !news.small.some(q => q.key === p.key)), ...news.small];
      const L = await write(c, { at, byHand, news, v, turn: c.letters.length }); await remembered(c, L, news);
      if (!alive()) return dropPics(L.id);
      c.book = old; letterPics(c, L, news.fresh, v); c.book = book; keepFine(c, v); c.small = [];
      diary('new', letter.line({ mood: 'new', news: { ...news, small: [] }, show, x: { noPress } }), L); await post(L);
    } finally { nowAt = null; }
  }
  async function write(c, { at, byHand, news, v, turn }) {
    const show = showFor(c), opening = await letter.hello({ byHand, turn, facts: news.fresh.map(p => show(p.what)).join('; '), ...(model ? { model } : {}) });
    return letter.build({ id: letterId(), at, site: nameOf(c), byHand, news, opening, pressed: !!v.press?.tried, ours: c.house, show });
  }
  // Pinecone, outside her computer: has something like this happened on this page before? Only real earlier notes count.
  async function remembered(c, L, news) {
    if (c.house) return;
    for (const [i, p] of news.fresh.slice(0, L.news.length).entries()) try {
      const page = `${c.host} ${p.where}`;
      if (!p.again) { const r = await memory.recall(p.what, page, `care-${L.id}`); if (r.ok && r.count) { L.news[i].met = { count: r.count, lastAt: r.lastAt }; L.text = letter.textOf(L); } }
      await memory.remember({ id: `care-${L.id}#${i + 1}`, text: p.what, page, at: L.at });
    } catch (e) { console.error('memory:', e.message); }
  }

  // The judge's press: something really breaks on the house site, she goes round it the way she does every morning,
  // and what she writes is compared with her last real morning there. Her own diary and book are left as they were.
  async function runDemo(job) {
    const vid = job.vid, d = demoOf(vid); if (!d || d.done || d.id !== job.demo) return;
    const c = house, show = showFor(c), t0 = Date.now(), add = text => { d.steps.push({ at: iso(), text }); keepDemo(vid, d); };
    countHand(vid); { const v = visitor(vid); if (v.lastKind !== 'test') v.lastKind = 'morning'; saveVisitor(v); }   // after a test of their own, "check again" still means that test
    nowAt = 'house';
    try {
      if (!Object.keys(c.book?.pages || {}).length) { d.stage = 'round'; add("Doris hasn't been round Snip & Style yet, so she goes once now, to know how it should be."); await morning({ vid: 'house', how: 'round' }); nowAt = 'house'; if (!Object.keys(c.book?.pages || {}).length) throw new Error('no first look'); }
      d.comparedWith = c.days.find(x => ['first', 'well', 'mended', 'new'].includes(x.mood))?.at || null;
      d.stage = 'breaking'; setHouse(d.broke.id); add(`We broke something on our sample site: ${d.broke.name.charAt(0).toLowerCase() + d.broke.name.slice(1)}. Doris hasn't been told.`);
      say(vid, 'desk', `A real visit, started by hand, on our own sample site with planted bugs. We broke something: ${d.broke.name.charAt(0).toLowerCase() + d.broke.name.slice(1)}. Doris hasn't been told.`, { demo: true });
      d.stage = 'round'; keepDemo(vid, d); watching = { vid, d, show };
      const v = await round(c, `morning-demo-${Date.now().toString(36)}`); if (v.turnedAway) throw new Error('turned away');
      const at = iso(), { news } = compare(c.book, v, at); d.stage = 'writing'; keepDemo(vid, d);
      d.found = news.fresh.some(p => FINDS[d.broke.id].test(p.key));
      if (news.fresh.length) { const L = await write(c, { at, byHand: true, news, v, turn: hand(vid).all }); letterPics(c, L, news.fresh, v); d.letter = L; }
      d.seconds = Math.round((Date.now() - t0) / 1000); d.stage = 'done'; d.done = true; keepDemo(vid, d);
      if (d.letter) await deliver(vid, d.letter, { demo: true }); else say(vid, 'doris', `I've been round Snip & Style. ${letter.line({ mood: 'well', news, show })}`, { demo: true });
      if (!d.found) say(vid, 'desk', `She missed it: ${d.broke.name.charAt(0).toLowerCase() + d.broke.name.slice(1)}.`, { demo: true });
    } catch (e) { console.error('morning demo:', e.message); d.done = true; d.stage = 'done'; d.stopped = 'fault'; keepDemo(vid, d); say(vid, 'desk', "Something of hers broke on the way, so this visit doesn't count for anything. Please try again.", { demo: true }); }
    finally { watching = null; nowAt = null; setHouse(null); }
  }

  // ---------- the round ----------
  const ROUND = path.join(DIR, 'round.txt');
  const lastRoundDay = () => { try { return fs.readFileSync(ROUND, 'utf8').slice(0, 10); } catch { return ''; } };
  // everyone she looks after who hasn't been seen today; the house site first
  function startRound(how = 'round') { if (lastRoundDay() === today()) return 0; fs.writeFileSync(ROUND, `${today()} ${how} ${iso()}\n`); const l = [house, ...owners()].filter(c => c.lastRound !== today()); for (const c of l) addRound({ kind: 'morning', vid: c.vid, how }); return l.length; }
  // the automation can be missed (it is skipped if it would be over an hour late): then she goes as soon as she's up
  function tick() { if (process.env.DORIS_LATE_ROUND === '0') return 0; const d = new Date(); d.setUTCHours(AT, 0, 0, 0); return Date.now() > d.getTime() + 1.2 * HOUR ? startRound('late') : 0; }
  // after a restart in the middle of a visit
  function interrupted(j) {
    if (j.demo) { const d = demoOf(j.vid); if (d && !d.done) { d.done = true; d.stage = 'done'; d.stopped = 'restarted'; keepDemo(j.vid, d); } say(j.vid, 'desk', "Doris's front desk restarted in the middle of that visit, so it stopped there. Please press again.", { demo: true }); }
    else if (j.how === 'hand') say(j.vid, 'desk', "Doris's front desk restarted while she was out. Send her round again when you're ready.");
    else if (!j.restarted) addRound({ ...j, restarted: true, again: true });
  }
  const run = job => job.demo ? runDemo(job) : morning(job);

  // ---------- what the page is told ----------
  const slim = L => L && { ...L };
  const offers = new Map();
  function offer(vid) {
    const v = visitor(vid), id = v.lastRecheck || v.lastTest, c = care(vid); if (!id || c?.on) return null;
    if (!offers.has(id)) { const rec = testRec(id); offers.set(id, rec?.site && !safety.PRACTICE.includes(rec.site) ? { rec: { site: rec.site, scope: rec.scope || '' }, problems: (rec.verdicts ? rec.verdicts.filter(p => p.now !== 'fixed') : rec.result.problems).length } : null); if (offers.size > 500) offers.delete(offers.keys().next().value); }
    const o = offers.get(id); return o && { site: nameOf(o.rec), problems: o.problems, full: owners().length >= LIM.sites };
  }
  function view(vid, origin = '') {
    const c = care(vid), knock = { on: knocker.devices(vid) > 0, devices: knocker.devices(vid) }; let out = null;
    if (c) { const show = showFor(c), known = Object.values(c.book?.problems || {});
      out = { on: c.on, stopped: c.stopped, site: nameOf(c), since: c.since, mornings: c.mornings, next: c.on ? nextRound() : null, now: nowAt === vid, unread: c.letters.filter(l => !c.seenAt || l.at > c.seenAt).length, letter: slim(c.letters[0]) || null, letters: c.letters.slice(0, 5).map(slim), days: c.days.slice(0, 14),
        knows: { pages: Object.keys(c.book?.pages || {}).length, mended: known.filter(p => p.state === 'mended' && !p.gone).length, broken: known.filter(p => p.state !== 'mended').sort((a, b) => a.severity - b.severity).map(p => ({ key: p.key, what: show(p.what), where: show(p.where), severity: p.severity, since: p.since.slice(0, 10), left: !!p.left, fullTestOnly: p.state === 'full' })) },
        knock, link: `${origin}/mine/${c.token}`, byHandLeft: handLeft(vid) }; }
    const d = demoOf(vid);
    return { care: out, careOffer: offer(vid), knock, house: { site: 'Snip & Style', url: `/s/${house.key}/`, since: house.since, mornings: house.mornings, next: nextRound(), now: nowAt === 'house', days: house.days.slice(0, 14), breaks: Object.entries(BREAKS).map(([id, name]) => ({ id, name })), left: handLeft(vid), free: !nowAt, demo: d ? { ...d, letter: slim(d.letter) } : null } };
  }
  const seen = vid => { const c = care(vid); if (!c) return { ok: false }; c.seenAt = iso(); c.lastCame = iso(); keep(c); return { ok: true }; };
  const came = vid => { const c = care(vid); if (c && Date.now() - Date.parse(c.lastCame) > HOUR) { c.lastCame = iso(); keep(c); } };
  // a picture from one of their own letters, or from their own press; anyone else gets nothing
  function pic(vid, id, name) { const mine = care(vid)?.letters.some(l => l.id === id) || demoOf(vid)?.letter?.id === id; if (!mine || !/^\d-(now|before)\.jpg$/.test(name)) return null; const f = path.join(PICS, id, name); return fs.existsSync(f) ? f : null; }
  const byToken = t => /^[a-f0-9]{48}$/.test(t || '') ? [...all.values()].find(c => c.token && c.token.length === t.length && crypto.timingSafeEqual(Buffer.from(c.token), Buffer.from(t)))?.vid || null : null;

  // ---------- typed words, and what she can answer from ----------
  function hears(vid, text) {
    const t = text.trim(), c = care(vid), before = visitor(vid).messages.at(-2);   // the message just before theirs
    // yes to her question about a full test: it leaves made-up entries, so only their own word starts it
    if (c?.on && (/^(yes,? )?(please )?(try|test) it properly\b/i.test(t) || (before?.ask === 'full' && /^(yes|yes,? please|please do|go on( then)?|ok(ay)?|sure|yes,? go on)[.! ]*$/i.test(t)))) return 'full';
    if (/^(yes,? )?(please )?(look after|keep an eye on|take care of) (it|this( (web)?site)?|my (web)?site)\b/i.test(t)) { take(vid); return true; }
    if (c?.on && (/\b(stop|quit) (coming|visiting|the (morning )?visits|looking after)\b/i.test(t) || /\bdon'?t come (back|round|any ?more)\b/i.test(t))) { stop(vid); return true; }
    if (c?.on && /^(please |doris,? )*(go|pop|come|nip) (round|over)( (it|to )?(my (web)?site)?)?( again)?( now)?( please)?[.!]?$/i.test(t)) { go(vid); return true; }
    return false;
  }
  function about(vid) {   // plain lines from her book and diary, for answering a question
    const c = care(vid), d = demoOf(vid), out = [];
    if (d?.done && Date.now() - Date.parse(d.at) < HOUR) { out.push(`She has just been round Snip & Style, a sample site, on a visit started by hand. What was broken on purpose: ${d.broke.name}. Did she find it: ${d.found ? 'yes' : 'no'}.`); if (d.letter) out.push(`Her letter: ${d.letter.text}`); }
    if (c) { const show = showFor(c); out.push(`She ${c.on ? 'looks' : 'used to look'} after ${nameOf(c)} every morning (${c.mornings} mornings so far). She only looks on those visits: she can't tell what the site's server does with a form once it is sent.`);
      for (const x of c.days.slice(0, 7)) out.push(`${x.at.slice(0, 10)}: ${x.line}`); if (c.letters[0]) out.push(`Her last letter (${c.letters[0].at.slice(0, 10)}): ${c.letters[0].text}`);
      const b = Object.values(c.book?.problems || {}).filter(p => p.state === 'broken'); if (b.length) out.push(`Wrong at her last visit: ${b.slice(0, 12).map(p => `${show(p.what)} (${show(p.where)}, since ${p.since.slice(0, 10)})`).join('; ')}`); }
    return out;
  }
  // the same, as facts, for her own written answers when Gemini can't be asked (desk/own-words.js)
  function notes(vid) {
    const c = care(vid), d = demoOf(vid), show = c && showFor(c);
    return { site: c ? nameOf(c) : null, on: !!c?.on, mornings: c?.mornings || 0, last: c?.days[0] ? { at: c.days[0].at, line: c.days[0].line } : null,
      broken: c ? Object.values(c.book?.problems || {}).filter(p => p.state === 'broken').sort((a, b) => a.severity - b.severity).map(p => ({ what: show(p.what), where: show(p.where) })) : [],
      demo: d?.done && !d.stopped && Date.now() - Date.parse(d.at) < HOUR ? { broke: d.broke.name, found: !!d.found, headline: d.letter?.headline || '' } : null };
  }
  return { nameOf, notes, take, tested, stop, leave, go, demo, run, startRound, tick, interrupted, view, seen, came, pic, byToken, hears, about, care, house: () => house, bookFrom, LIM };
}
module.exports = { create };
