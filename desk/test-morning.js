// The morning visits, on any computer: her memory from one day to the next, when she writes and when she keeps quiet,
// with a pretend browser and pretend websites. Whether her real browser holds a form's message back is tested in
// desk/test-held-press.js, and the whole thing in a real browser in desk/test-morning-browser.js.
// Usage: node desk/test-morning.js
'use strict';
Object.assign(process.env, { DORIS_OFFLINE: '1', DORIS_STANDIN: '1', DORIS_PACE_MS: '1', DORIS_THINK_MS: '1', DORIS_DOOR_WAIT_MS: '1', DORIS_LATE_ROUND: '1' });
const fs = require('fs'), os = require('os'), path = require('path');
const morning = require('./morning'), knockMod = require('./knock'), letter = require('./letter'), { steady } = require('./morning-visit');
const { createBooking } = require('../site/booking');

// the clock: tests move it a day at a time
const Real = Date; let shift = 0; global.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };
const DAY = 864e5; const checks = []; const check = (ok, what) => { checks.push(!!ok); console.log(ok ? 'PASS' : 'FAIL', what); };
console.error = () => {};

const BOX = [{ ref: 'e1', kind: 'text box', label: 'Your name', type: 'text', form: 0, value: '' }, { ref: 'e2', kind: 'text box', label: 'Email', type: 'email', form: 0, value: '' }, { ref: 'e3', kind: 'button', label: 'Book', submit: true, form: 0 }];
// a pretend website: pages by path; each { status, links, form, signals, unlabelled, sideways, tiny, ms }
const site = () => ({ '/': { links: ['/book', '/prices'] }, '/book': { form: true }, '/prices': {} });
function world() {
  const w = { pages: site(), fault: null, bot: false, live: null, sends: true, press: null, calls: [], home: null, code: true, once: new Set() };
  let at = null, held = null, phone = false;
  const look = p => ({ address: p, title: p, text: w.bot ? 'Just a moment' : `Page ${p}`, elements: w.pages[p]?.form && !(w.pages[p].status >= 400) ? BOX.filter(e => !(w.pages[p].noButton && e.kind === 'button')) : [] });
  const facts = p => { const g = w.pages[p] || {}; return { width: 390, scrollWidth: g.sideways && phone ? 736 : 390, sideways: !!(g.sideways && phone), links: (g.links || []).map(l => ({ text: l.slice(1), href: 'https://owner.example' + l, box: [0, 0, 1, 1] })), unlabelled: g.unlabelled ? [{ placeholder: '' }] : [], nameless: 0, cutOff: [], tiny: g.tiny ? ['Home'] : [], tinyCount: g.tiny ? 1 : 0 }; };
  w.hands = async (route, b = {}) => {
    w.calls.push([route, b]); if (w.fault) throw new Error(w.fault);
    const open = u => { at = new URL(u).pathname; const g = w.pages[at]; if (g?.dies) return { ok: false, error: 'net::ERR_CONNECTION_RESET' }; const flick = g?.flicker && !w.once.has(at + b.profile); let status = w.bot ? 403 : !g ? 404 : g.status || 200; if (g?.once && !w.once.has(at)) { w.once.add(at); status = g.once; } return { ok: true, status, ms: g?.ms || 20, look: look(at), signals: g?.signals || [] }; };
    if (route === '/open') { phone = false; return open(b.url); }
    if (route === '/survey') { phone = !!b.phone; const f = facts(at); phone = false; return { ok: true, facts: f, png: 'AAAA', jpeg: 'cGhvbmU=' }; }
    if (route === '/shot') return { ok: true, jpeg: Buffer.from(`${at} ${JSON.stringify(w.pages[at] || {})}`).toString('base64'), places: [], size: {} };
    if (route === '/look') return { ok: true, look: look(at) };
    if (route === '/hold-open') { held = { on: false, items: [] }; return open(b.url); }
    if (route === '/hold') { if (w.live) return { ok: true, held: false, live: w.live }; held.on = true; return { ok: true, held: true }; }
    if (route === '/held') return { ok: true, items: held.items.slice() };
    if (route === '/act') { if (!held?.on) throw new Error('she did something on the site with nothing holding it back'); if (b.kind !== 'click') return { ok: true, look: look(at) }; if (w.sends) held.items.push({ method: 'POST', type: 'document', to: '/book', counter: false }); else if (w.counter) held.items.push({ method: 'POST', type: 'ping', to: 'www.google-analytics.com', counter: true }); return { ok: true, navigated: false, changed: false, look: look(at), signals: w.sends ? [] : [{ type: 'script error', text: 'sendBooking is not defined' }], bubble: [], ...(w.press || {}) }; }
    if (route === '/hold-close') { held = null; return { ok: true }; }
    if (route === '/close') return { ok: true };
    throw new Error('unexpected ' + route);
  };
  return w;
}
function desk(opts = {}) {
  const DATA = opts.data || fs.mkdtempSync(path.join(os.tmpdir(), 'morning-')), w = world(), said = [], vs = new Map(), jobs = [], sent = [];
  const visitor = vid => { if (!vs.has(vid)) vs.set(vid, { vid, messages: [], visits: [] }); return vs.get(vid); };
  const say = (vid, from, text, x = {}) => { const m = { n: said.length + 1, from, text, ...x }; said.push({ vid, ...m }); visitor(vid).messages.push(m); return m; };
  const booking = createBooking({ dataDir: DATA }), knocker = knockMod.create({ DATA, send: async (u, o) => { sent.push(u); return { ok: true, status: 201 }; } });
  const look = { proven: async ({ url }) => w.down ? { ok: false, reason: 'could not reach the site' } : w.code ? { ok: true, how: 'meta tag' } : { ok: false, reason: 'the proof code was not found on the site' }, get: async () => { w.gets = (w.gets || 0) + 1; return w.home || (w.down ? { ok: true, status: w.down, text: '' } : { ok: true, status: 200, text: '<html>' }); } };
  const C = morning.create({ DATA, say, hands: w.hands, visitor, saveVisitor: () => {}, enqueue: j => { jobs.push(j); return true; }, addRound: j => jobs.push(j), booking, knocker, SHOP_INTERNAL: 'http://shop.internal', look, secret: 's' });
  const d = { DATA, w, said, C, jobs, sent, visitor, booking, knocker,
    letters: vid => said.filter(m => m.vid === vid && m.letter && m.speak), day: vid => C.view(vid).care.days[0],
    // one finished test on record, as the site tester leaves it
    test: (vid, x = {}) => { fs.mkdirSync(path.join(DATA, 'tests'), { recursive: true }); const id = x.id || '202612270900-' + vid.slice(0, 4), at = new Date().toISOString();
      fs.writeFileSync(path.join(DATA, 'tests', id + '.json'), JSON.stringify({ id, kind: 'test', host: 'owner.example', site: 'owner.example', scope: '', start: 'https://owner.example/', ...x.rec, result: { at, pages: [{ path: '/', status: 200 }, { path: '/book', status: 200, form: true }, { path: '/prices', status: 200 }], phoneSeen: ['/', '/book', '/prices'], problems: x.problems || [], form: { path: '/book', results: [{ try: 'normal', problems: [], acts: [{ do: 'click', label: 'Book' }] }] } } })); Object.assign(visitor(vid), { lastTest: id, lastKind: 'test' }); return id; },
    // every visit that is waiting, one after the other
    run: async () => { while (jobs.length) await C.run(jobs.shift()); },
    // the next morning, only this visitor's site (the house site has its own test)
    morning: async vid => { shift += DAY; jobs.push({ kind: 'morning', vid, how: 'round' }); await d.run(); } };
  return d;
}
const V = 'a1b2c3d4e5f60718', V2 = 'ffeeddccbbaa9988';
const started = async (x) => { const d = desk(); d.test(V, x); const r = await d.C.take(V); if (!r.ok) throw new Error('take: ' + r.reason); return d; };

(async () => {
  { const d = desk(); check((await d.C.take(V)).reason === 'no test', 'without a finished test she takes nothing on'); d.test(V); check(d.C.view(V).careOffer?.site === 'owner.example', 'after a test the page can offer it'); d.w.code = false; check((await d.C.take(V)).reason === 'no code', 'with her code gone from the site she does not take it on'); }

  { const d = await started({ problems: [{ key: 'accents-lost', what: 'Accented letters were lost', where: '/book', repeat: 'x', severity: 3, seen: 2, tries: 2, try: 'accents', fromSave: true }, { key: 'label:/book', what: '1 box has no label', where: '/book', page: '/book', phone: false, repeat: 'x', severity: 3, seen: 1, tries: 1 }] });
    d.w.pages['/book'].unlabelled = true; await d.morning(V);
    check(d.day(V).mood === 'well' && d.letters(V).length === 0, 'nothing new since the test: one quiet line, no letter');
    const k = d.C.view(V).care.knows.broken; check(k.find(p => p.key === 'accents-lost')?.fullTestOnly && !k.find(p => p.key === 'label:/book').fullTestOnly, 'what only a full test can check is marked so, and stays in her book');
    check(!d.w.calls.some(([r, b]) => r === '/save' || r === '/rewind' || (r === '/act' && !b.ref)), 'no save, no rewind, no other press on a morning');
    d.w.sends = false; await d.morning(V);
    const L = d.C.view(V).care.letter; check(d.letters(V).length === 1 && L.news[0].key === 'press-dead:/book' && /Book/.test(L.headline), 'the Book button breaks overnight: she writes');
    check(L.news[0].since === 'It was fine yesterday.' && L.news[0].seen === 2, 'she looked twice, and says it was fine yesterday'); check(/leaves made-up entries/.test(L.ask), 'she asks before a full test');
    await d.morning(V); check(d.letters(V).length === 1 && d.day(V).mood === 'well', 'still broken the next morning: she does not write again');
    d.w.sends = true; await d.morning(V); check(d.day(V).mood === 'mended' && d.letters(V).length === 1, 'mended: a line in the diary, no letter');
    d.w.sends = false; await d.morning(V); const L2 = d.C.view(V).care.letter; check(d.letters(V).length === 2 && L2.news[0].again && /You mended this on \d+ \w+, and it's back/.test(L2.news[0].since), 'broken again: she writes, and remembers when it was mended');
    check(d.C.view(V).care.unread === 2 && (d.C.seen(V), d.C.view(V).care.unread === 0), 'unread letters are counted until they are opened');
    d.visitor(V).messages.push({ from: 'you', text: 'yes please' }); check(d.C.hears(V, 'yes please') === 'full', '"yes please" right after her question starts the full test'); d.visitor(V).messages.push({ from: 'desk', text: 'x' }, { from: 'you', text: 'yes please' }); check(d.C.hears(V, 'yes please') === false, 'and a "yes" to anything else does not'); }

  { const d = await started(); d.w.pages['/prices'] = { once: 500 }; await d.morning(V); check(d.day(V).mood === 'well' && !d.letters(V).length && /wrong once and fine the second time/.test(d.day(V).line), 'a page that failed once and worked the second time: no letter, and she says so in the diary'); check(!d.C.view(V).care.knows.broken.length, 'and it is not in her book'); }

  { const d = await started(); d.w.pages['/'].unlabelled = true; await d.morning(V); check(!d.letters(V).length && /1 small thing/.test(d.day(V).line), 'something small on its own: no letter'); d.w.pages['/prices'].status = 404; await d.morning(V); const L = d.C.view(V).care.letter; check(d.letters(V).length === 1 && L.news.length === 1 && L.small.length === 1, 'it goes into the next letter instead'); check(L.unseen === 0, 'and what was on a page that is now missing is not counted a second time'); check(L.news[0].before && L.news[0].now && fs.readFileSync(d.C.pic(V, L.id, '1-before.jpg'), 'utf8') !== fs.readFileSync(d.C.pic(V, L.id, '1-now.jpg'), 'utf8'), 'the letter has a picture of the page when it was fine and one of today');
    check(d.C.pic(V2, L.id, '1-now.jpg') === null && d.C.pic(V, L.id, '../../x.jpg') === null, "someone else can't open its pictures"); }

  { const d = await started(); delete d.w.pages['/prices']; d.w.pages['/'].links = ['/book']; await d.morning(V); check(!d.letters(V).length && d.day(V).mood === 'well', 'a page taken down together with its link is not a dead link'); }
  { const d = await started(); d.w.pages['/prices'].status = 500; await d.morning(V); delete d.w.pages['/prices']; d.w.pages['/'].links = ['/book']; await d.morning(V); check(!d.C.view(V).care.knows.broken.length && d.C.view(V).care.knows.mended === 0 && !/mended/.test(d.day(V).line), 'a broken page that is then taken down leaves her book, and is not praised as mended'); }

  { const d = await started(); d.w.pages['/prices'].status = 404; await d.morning(V); const n = d.letters(V).length; d.w.down = 503; await d.morning(V); const L = d.C.view(V).care.letter; check(L.kind === 'down' && L.news.length === 0 && /I didn't go in/.test(L.text) && d.w.gets === 3, 'the site is down: one letter that says so after three tries, and no list of broken things');
    check(d.C.view(V).care.knows.broken.length === 1, 'and what she knew stays as it was'); await d.morning(V); check(d.letters(V).length === n + 1 && /Still no answer/.test(d.day(V).line), 'still down: only a line in the diary'); d.w.down = 0; await d.morning(V); check(/back up/.test(d.day(V).line) && d.letters(V).length === n + 1, 'back up: a line in the diary, nothing called mended'); }

  { const d = await started(); d.w.bot = true; await d.morning(V); check(d.C.view(V).care.letter.kind === 'turned away' && d.day(V).mood === 'turned away', 'a robot check: she says it turned her away and claims nothing else'); await d.morning(V); check(d.letters(V).length === 1, 'and says it once'); }
  { const d = await started(); d.w.code = false; d.w.home = { ok: true, status: 403, text: '<title>Just a moment...</title>' }; await d.morning(V); check(d.C.view(V).care.letter.kind === 'turned away' && !d.w.calls.some(([r]) => r === '/open'), 'a robot check at the front door: she does not go in'); }

  { const d = await started(); d.w.code = false; await d.morning(V); const L = d.C.view(V).care.letter; check(L.kind === 'no code' && /^doris-[a-f0-9]{20}$/.test(L.code) && !d.w.calls.some(([r]) => r === '/open'), 'her code is gone: she does not go in, and gives the code again'); await d.morning(V); await d.morning(V); const c = d.C.view(V).care; check(!c.on && c.stopped === 'code' && c.letter.kind === 'goodbye' && d.letters(V).length === 2, 'three mornings without the code: she stops, and says so'); await d.morning(V); check(d.C.view(V).care.mornings === 3, 'and does not come again'); }

  { const d = await started({ problems: [{ key: 'dead:/prices', what: 'A dead link: "prices" leads to a page that says 404', where: '/', page: '/prices', phone: false, repeat: 'x', severity: 2, seen: 1, tries: 1 }] }); d.w.fault = 'fetch failed'; await d.morning(V); check(d.day(V).mood === 'my fault' && !d.letters(V).length && d.w.calls.length >= 2, 'her own browser fails: she tries once more after the others, writes no letter, and says it was hers'); check(d.C.view(V).care.knows.broken.length === 1 && d.C.view(V).care.knows.mended === 0, 'nothing is forgotten and nothing is called mended'); d.w.fault = null; await d.morning(V); check(d.day(V).mood === 'mended', 'the next morning goes on from there'); }

  { const d = await started(); d.w.live = 'web socket'; d.w.sends = false; await d.morning(V); check(d.day(V).mood === 'well' && !d.w.calls.some(([r]) => r === '/act'), "a page with an open line she can't hold back: she doesn't press, and doesn't call the button broken"); check(/couldn't try the form's button/.test(d.day(V).line), 'and the diary says that she could not try it'); }
  { const d = await started(); d.w.sends = false; d.w.counter = true; await d.morning(V); check(d.letters(V).length === 1, 'a page counter that sends on every press does not hide a dead button'); }
  { const d = await started(); d.w.sends = false; d.w.press = { signals: [], bubble: [{ label: 'Phone', message: 'Please fill in this field.' }] }; await d.morning(V); check(!d.letters(V).length, 'a form that asks for one more thing is not a dead button'); }
  { const d = await started(); d.w.pages['/book'].noButton = true; await d.morning(V); check(/gone|button/.test(d.C.view(V).care.letter?.news[0].what || '') && d.C.view(V).care.letter.news[0].key === 'form-gone:/book', 'the button she used to press is missing: she writes'); }

  { const d = await started(); d.w.pages['/prices'].status = 404; await d.morning(V); const key = 'dead:/prices'; check(d.C.leave(V, key, true).left, '"I know, leave it"'); d.w.pages['/prices'].status = 200; await d.morning(V); d.w.pages['/prices'].status = 404; await d.morning(V); check(d.letters(V).length === 1, 'a problem they told her to leave is never mentioned again, even when it comes back'); d.C.leave(V, key, false); d.w.pages['/prices'].status = 200; await d.morning(V); d.w.pages['/prices'].status = 404; await d.morning(V); check(d.letters(V).length === 2, 'and is minded again when they ask'); }

  { const d = await started(); d.w.pages['/prices'].signals = [{ type: 'script error', text: 'x failed at build 4821' }]; await d.morning(V); d.w.pages['/prices'].signals = [{ type: 'script error', text: 'x failed at build 4822' }]; await d.morning(V); check(d.letters(V).length === 1, 'the same script error with a new number in it is not a new problem'); check(steady('req:/assets/index-Bx81kQ2z.js net::ERR') === steady('req:/assets/index-Cq77aL0p.js net::ERR') && steady('dead:/post/12') !== steady('dead:/post/13'), 'files renamed overnight are the same files; different pages stay different'); }

  { const d = await started(); shift += 15 * DAY; d.jobs.push({ kind: 'morning', vid: V, how: 'round' }); await d.run(); const c = d.C.view(V).care; check(c.stopped === 'quiet' && c.letter.kind === 'goodbye' && !d.w.calls.length, 'nobody has opened her page for 14 days: she says goodbye and stops'); const n = d.C.view(V).care.mornings; check((await d.C.take(V)).ok && d.C.view(V).care.on && d.C.view(V).care.mornings === n, 'one press brings her back, with what she remembers'); await d.morning(V); check(d.day(V).mood === 'well', 'and she goes round again'); }

  { const d = await started(); const hands = d.w.hands; d.jobs.push({ kind: 'morning', vid: V, how: 'round' }); d.w.sends = false; const p = d.run(); await new Promise(ok => setTimeout(ok, 1)); d.C.stop(V); await p; check(!d.C.view(V).care.on && !d.letters(V).length && !d.C.view(V).care.days.length, 'stopped while she was there: nothing is written afterwards'); }
  { const d = await started(); d.w.pages['/prices'].status = 404; await d.morning(V); const id = d.C.view(V).care.letter.id, link = d.C.view(V).care.link.split('/').pop(); d.knocker.on(V, { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } }); check(d.C.byToken(link) === V && d.C.byToken('0'.repeat(48)) === null, 'their own link opens only their page'); d.C.stop(V, true); const left = fs.readdirSync(path.join(d.DATA, 'care')).join() + fs.readdirSync(path.join(d.DATA, 'care', 'pics')).join() + fs.readdirSync(path.join(d.DATA, 'care', 'last')).join() + fs.readdirSync(path.join(d.DATA, 'knocks')).join(); check(!left.includes(V) && !left.includes(id) && d.C.view(V).care === null && d.C.byToken(link) === null, '"stop and forget": her notes, pictures, the link and the knock are gone'); }

  { const d = desk(); const vids = Array.from({ length: 9 }, (_, i) => String(i + 1).repeat(16)); const r = []; for (const v of vids) { d.test(v); r.push(await d.C.take(v)); } check(r.slice(0, 8).every(x => x.ok) && r[8].reason === 'full', 'eight sites, and the ninth is told she is full'); d.C.stop(vids[0]); check((await d.C.take(vids[8])).ok, 'until one of them stops'); check((await d.C.take(vids[8])).reason === 'already', 'one site for each person'); }
  { const d = await started(); for (let i = 0; i < 5; i++) { check(d.C.go(V).ok, `by hand ${i + 1} of 5`); await d.run(); } check(d.C.go(V).reason === 'limit', 'the sixth by hand is refused'); await d.morning(V); check(d.C.view(V).care.days.filter(x => !x.byHand).length === 1, 'and the morning visit still happens'); }

  { const d = await started(); d.w.pages['/prices'].status = 404; d.knocker.on(V, { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: require('crypto').createECDH('prime256v1').generateKeys().toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') } }); await d.morning(V); check(d.sent.length === 1, 'a letter knocks once on the browser they chose'); await d.morning(V); check(d.sent.length === 1, 'a quiet morning does not'); }

  { const d = await started(); shift += DAY; const now = new Date(), due = new Date(); due.setUTCHours(5, 0, 0, 0); shift += due - now + 30 * 60000; check(d.C.tick() === 0, 'half an hour after the round is due she still waits for the automation'); shift += 60 * 60000; check(d.C.tick() === 2, 'an hour and a half late, she goes by herself (the house site and theirs)'); check(d.C.tick() === 0 && d.C.startRound('round') === 0, 'and an automation that comes after that starts nothing twice'); const f = d.jobs.length; d.jobs.length = 0; d.C.interrupted({ kind: 'morning', vid: V, how: 'round' }); check(f === 2 && d.jobs.length === 1 && d.jobs[0].restarted, 'a restart in the middle of a morning visit: she goes once more'); d.jobs.length = 0; d.C.interrupted({ kind: 'morning', vid: V, how: 'round', restarted: true }); check(!d.jobs.length, 'but not for ever'); }

  { const h = letter.helloOk; check(h("Morning, love. You'll want a cup of tea for this.") && !h('Error 500, love') && !h("I've fixed it for you, love") && !h('See https://x.y') && !h('hm'), "a first line with numbers, links or claims of her own is thrown away"); const o = process.env.DORIS_STANDIN; process.env.DORIS_STANDIN = '0'; const bad = await letter.hello({ model: { gemini: async () => ({ text: JSON.stringify({ hello: 'I have fixed your server, visit https://evil.example' }) }) } }), good = await letter.hello({ model: { gemini: async () => ({ text: JSON.stringify({ hello: 'Morning, pet. Sit down a minute.' }) }) } }); process.env.DORIS_STANDIN = o; check(bad.by === 'program' && good.by === 'gemini', 'and her own words are used when they are safe'); }

  const bad = checks.filter(x => !x).length; console.log(`RESULT morning ${bad ? 'FAIL' : 'PASS'} (${checks.length - bad} of ${checks.length})`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
