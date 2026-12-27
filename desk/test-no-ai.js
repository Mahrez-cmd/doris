// What a visitor gets when Gemini says no: the free allowance is used up, it is overloaded, it doesn't answer, or it
// answers nonsense. Nobody may see an error, wait long, or lose a test or a visit, and she may not keep asking.
// A pretend Gemini does the refusing, so none of the real allowance is used.
// Usage: node desk/test-no-ai.js           on any computer, in about a minute: with a front desk and a pretend browser of its own
//        node desk/test-no-ai.js PORT      a test copy that is already running with her real computer, started with
//                                          DORIS_GEMINI_URL=http://127.0.0.1:8199 and without DORIS_STANDIN
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const LIVE = Number(process.argv[2]) || 0, GP = LIVE ? 8199 : 17000 + process.pid % 900, P = LIVE || 18000 + process.pid % 1000 * 3, B = `http://127.0.0.1:${P}`;
process.env.DORIS_GEMINI_URL = `http://127.0.0.1:${GP}`; delete process.env.DORIS_STANDIN;
const brain = require('./brain'), own = require('./own-words'), letter = require('./letter'), { sticksOut } = require('./tester-explore');
const nap = ms => new Promise(ok => setTimeout(ok, ms)), checks = [], check = (ok, what, more = '') => { checks.push(!!ok); console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : String(more).slice(0, 400)); };
const RAW = /\b(429|503|quota|RESOURCE_EXHAUSTED|generativelanguage|did not answer|Gemini answered|undefined|NaN|null|\[object)\b|[{}]/;

// the pretend Gemini: "saying" is how it answers now
let saying = 'daily', asked = 0;
const no = (code, status, message, details) => [code, JSON.stringify({ error: { code, message, status, details } })];
const TOO_MANY = 'You exceeded your current quota, please check your plan and billing details.', quota = id => ({ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: id, quotaValue: '500' }] }), retry = s => ({ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: s + 's' });
const ANSWERS = { daily: () => no(429, 'RESOURCE_EXHAUSTED', TOO_MANY, [quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), retry(9663)]), 'daily, back soon': () => no(429, 'RESOURCE_EXHAUSTED', TOO_MANY, [quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), retry(2)]),
  'minute, then fine': n => n === 1 ? no(429, 'RESOURCE_EXHAUSTED', TOO_MANY, [quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), retry(1)]) : ANSWERS.fine(), minute: () => no(429, 'RESOURCE_EXHAUSTED', TOO_MANY, [quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), retry(31)]), 'no reason': () => [429, 'Too many requests'],
  'one step, then daily': n => n === 1 ? [200, JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ say: '', action: { kind: 'wait' } }) }] } }] })] : ANSWERS['daily, back soon'](), busy: () => no(503, 'UNAVAILABLE', 'This model is currently experiencing high demand.'), empty: () => [200, JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] })], nonsense: () => [200, JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Well, love, I would press' }] } }] })], page: () => [200, '<html>Bad gateway</html>'],
  fine: () => [200, JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Right as rain, love.' }] } }] })], silent: () => null };
const gemini = http.createServer((q, r) => { q.resume(); q.on('end', () => { asked++; const a = ANSWERS[saying](asked); if (a) { r.writeHead(a[0], { 'content-type': 'application/json' }); r.end(a[1]); } }); });
const say = how => { saying = how; asked = 0; };

async function asksOnce() {
  const go = async (how, patience, f = p => brain.gemini('s', [{ text: 'q' }], null, 50, p)) => { say(how); const t = Date.now(); try { const r = await f(patience); return { text: r.text, ms: Date.now() - t, asked }; } catch (e) { return { why: e.why, message: e.message, ms: Date.now() - t, asked }; } };
  const clear = async () => { const real = Date.now; Date.now = () => real() + 36e5; say('fine'); await brain.gemini('s', [{ text: 'q' }], null, 50); Date.now = real; };   // an hour later it answers again
  let x = await go('daily', 60000); check(x.why === 'allowance' && x.asked === 1 && x.ms < 1000, 'the allowance is used up: she asks once and knows', JSON.stringify(x));
  x = await go('fine', 60000); check(x.why === 'allowance' && x.asked === 0 && x.ms < 50, 'after that nobody waits, and Gemini is left alone', JSON.stringify(x)); await clear(); check(!brain.resting(), 'half an hour later she asks again, and it works');
  x = await go('minute, then fine', 60000); check(x.text === 'Right as rain, love.' && x.asked === 2 && !brain.resting(), 'too many in one minute: she waits as long as Gemini says, and gets her answer', JSON.stringify(x));
  x = await go('minute', 5000); check(x.why === 'busy' && x.asked === 1 && x.ms < 1000, "a person who asked something isn't kept waiting half a minute", JSON.stringify(x)); await clear();
  x = await go('no reason', 5000); check(x.why === 'allowance' && x.ms < 6000, 'a refusal that gives no reason is taken for the allowance', JSON.stringify(x)); await clear();
  x = await go('busy', 6000); check(x.why === 'busy' && x.asked === 2 && x.ms < 6000, 'overloaded: she tries twice and stops within the time she was given', JSON.stringify(x)); await clear();
  x = await go('silent', 2000); check(x.why === 'busy' && x.ms < 3500, 'no answer at all: she stops waiting', JSON.stringify(x)); await clear();
  for (const how of ['empty', 'page']) { x = await go(how, 5000); check(x.why === 'busy' && !RAW.test(x.message), `an answer with nothing in it (${how}) is no answer`, JSON.stringify(x)); }
  const look = { address: '/', title: 't', text: 'x', elements: [] }; x = await go('nonsense', 0, () => brain.decide({ look, steps: [], notes: [], left: 5 })); check(x.why === 'busy' && !/press/.test(x.message), 'a step that is not a step stops her shopping, and is not shown', JSON.stringify(x));
  await go('busy', 100); say('fine'); { const real = Date.now, t0 = real(); let off = 28000; Date.now = () => real() + off; const r = await brain.gemini('s', [{ text: 'q' }], null, 50, 60000).catch(e => ({ why: e.why })); Date.now = real; check(r.text && real() - t0 < 5000, "one visitor's refusal doesn't stop another's shopping: she sits out the pause and goes on", JSON.stringify(r)); }
  say('daily'); const t = Date.now(), h = await letter.hello({ byHand: true, facts: 'x' }); check(h.by === 'program' && h.text && Date.now() - t < 1000, 'her letter opens with a line of her own', JSON.stringify(h)); await clear();
}
function herNotes() {
  const p = (what, where, x = {}) => ({ what, where, repeat: `Open ${where}`, severity: 2, key: 'x', ...x }), test = { host: 'Snip & Style', recheck: false, fixed: [], fine: ['Pressed twice'], problems: [p('The server failed (error 500)', '/book', { repeat: 'On /book, she typed a 144-letter name' }), p('A dead link: "Prices" leads to a page that says 404', '/'), p('At phone size (390 px) the page scrolls sideways: it is 736 px wide', '/', { key: 'phone-sideways:/' }), p('A wrong email was accepted', '/book')] };
  const mornings = { site: 'Snip & Style', on: true, mornings: 3, last: { at: '2026-12-27T05:00:00Z', line: 'All well. Nothing new.' }, broken: [p('A dead link: "Prices"', '/')], demo: null }, shop = { steps: [1, 2, 3], notes: ['On /basket: the price went up'], outcome: 'stuck', complaint: 'I pressed "Continue" and nothing happened.' };
  const demo = { ...mornings, site: null, demo: { broke: 'The Book button stops working', found: true, headline: '"Book" does nothing when I press it' } }, A = (q, x, why = 'allowance') => own.answer(q, why, x);
  for (const [q, x, want] of [["What's the worst one?", { test }, /worst thing on Snip & Style: The server failed/], ['How do I see the prices problem?', { test }, /"Prices" leads to a page/], ['Anything wrong on a phone?', { test }, /On a phone, Snip & Style had 1 problem/], ['What worked fine?', { test }, /pressed twice/], ['What about the email?', { test }, /wrong email was accepted/], ['Tell me everything', { test }, /I found 4 problems on Snip & Style, worst first:\n1\. The server failed.*\n2\. .*\n3\. .*\nThere is 1 more/],
    ['What have I still got to fix, is it fixed?', { test: { ...test, recheck: true, fixed: [1, 2], problems: test.problems.slice(0, 1) } }, /2 things were fixed and 1 wasn't/], ['What did you find?', { test: { ...test, problems: [] } }, /found no problems on Snip & Style that I could show you again/], ['How was it yesterday morning?', { test, mornings }, /3 mornings so far\. My last visit, on 27 December: All well/], ['Did you find it?', { mornings: demo }, /the Book button stops working\. I found it: "Book" does nothing/], ['Did you find it?', { mornings: { ...demo, demo: { ...demo.demo, found: false } } }, /I missed it/],
    ['Why did you stop?', { shop }, /stuck in the jumper shop after 3 steps\. I pressed "Continue"/], ['What did you notice?', { shop }, /On \/basket: the price went up/], ['Hello Doris!', { test }, /I'm Doris\. Give me a link/], ['Who are you?', {}, /I'm Doris\./], ['Is this site any good for selling hats?', {}, /I'm Doris\./]]) { const a = A(q, x); check(want.test(a) && /^I can't chat properly just now, love\. The free AI I talk with has used up its allowance for now\./.test(a) && !RAW.test(a), `"${q}"`, a); }
  check(/isn't answering\./.test(A('Hello', {}, 'busy')) && !/allowance/.test(A('Hello', {}, 'busy')), 'when it is only busy she says that instead');
  for (const why of ['allowance', 'busy']) for (const s of [own.shut(why), own.stopped(why, 0), own.stopped(why, 4)]) check(!RAW.test(s) && /AI/.test(s), `no shopping (${why}): "${s.slice(0, 70)}"`, s);
  check(sticksOut({ kind: 'table', name: '', starts: 'Opening hours' }) === '. What sticks out: the table that starts "Opening hours"' && sticksOut(undefined) === '' && sticksOut({ kind: 'page' }) === '', 'a page that slides sideways: the part that sticks out is named when she can tell');
}

class Visitor {
  constructor() { this.cookie = ''; this.n = 0; }
  async req(p, b) { const r = await fetch(B + p, { method: b ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie: this.cookie }, body: b && JSON.stringify(b) }), c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0]; return r.json(); }
  state() { return this.req('/api/state'); }
  // does something, waits until it is over, and gives what was said since
  async after(p, b, over = s => !s.busy && !s.queue && s.messages.at(-1)?.from !== 'you', max = 300) { const t = Date.now(), n = (await this.state()).messages.at(-1)?.n || 0; await this.req(p, b); let s; for (let i = 0; i < max * 5; i++) { await nap(200); s = await this.state(); if (over(s)) break; } const m = s.messages.filter(x => x.n > n && x.from !== 'you'); return { s, m, ms: Date.now() - t, all: m.map(x => x.text).join('\n') }; }
}
const clean = (x, what) => check(!RAW.test(x.all), `${what}: no raw error`, x.all);
async function visitors() {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break; } catch {} await nap(200); }
  const V = new Visitor(); let s = await V.state(), x; const visits = s.today; say('daily');
  x = await V.after('/api/chat', { text: 'What do you do, Doris?' }); check(x.m.length === 1 && x.m[0].from === 'doris' && x.m[0].own && /I'm Doris/.test(x.all) && x.ms < 4000, 'chat: she answers in her own words, at once', x.all); clean(x, 'chat'); check(asked === 1, 'and Gemini was asked once', asked);
  check(/used up its free allowance/.test(x.s.brain), 'the page says why', x.s.brain);
  x = await V.after('/api/go', {}); check(/^Doris can't go shopping just now/.test(x.all) && x.ms < 3000 && x.s.today === visits, "the jumper shop: she says she can't, and it isn't counted", `${x.all} ${x.s.today}`); clean(x, 'the jumper shop');
  x = await V.after('/api/test-demo', {}, s => !s.busy && s.tests.mine > 0); check(/I looked at \d+ page/.test(x.all) && x.s.tests.mine === 1, `a site test: the whole list, in ${Math.round(x.ms / 1000)} s`, x.all); clean(x, 'a site test'); if (LIVE) check(/rewinding my computer \d\d? times/.test(x.all) && !/fault on (my|her) side/.test(x.all), 'with every try of the form and every rewind done', x.all);
  x = await V.after('/api/chat', { text: 'What did you find?' }); check(x.m[0]?.own && /from my notes/.test(x.all) && /Jolly Jumpers/.test(x.all), 'a question about it: from her notes', x.all); clean(x, 'a question');
  x = await V.after('/api/recheck', {}, s => !s.busy && s.tests.mine > 1); check(/I checked again/.test(x.all), 'a second check works', x.all); clean(x, 'a second check');
  x = await V.after('/api/morning-demo', { what: 'hours' }, s => s.house.demo?.done); const d = x.s.house.demo; check(d && !d.stopped, `the judge's press: a whole visit, in ${d?.seconds} s`, JSON.stringify(d)); clean(x, "the judge's press");
  if (LIVE) check(d.found && d.letter.helloBy === 'program' && /What sticks out: the table that starts "Opening hours/.test(d.letter.text), 'her letter opens with her own line and names the opening hours', d.letter?.text);
  check(asked === 1, 'all that time Gemini was asked no second time', asked);
}
// it runs out while she is shopping, then comes back
async function runsOut() {
  const W = new Visitor(), ready = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) return; } catch {} await nap(200); } }; await ready(); const before = (await W.state()).today; let x;
  say('one step, then daily'); x = await W.after('/api/go', {}); check(/Doris had to stop after 1 step: .*It isn't the shop's fault/.test(x.all) && x.s.today === before + 1, 'it runs out while she is shopping: she says why she stopped', `${x.all} ${x.s.today}`); clean(x, 'stopped halfway');
  x = await W.after('/api/chat', { text: 'What happened in there?' }); check(x.m[0]?.own && /I stopped after 1 step in the jumper shop/.test(x.all), 'and tells how far she got', x.all);
  await nap(2300); say('daily, back soon'); x = await W.after('/api/go', {}); check(/^Doris can't go shopping just now/m.test(x.all) && x.s.today === before + 1, 'refused at her very first step: not counted as a visit', `${x.all} ${x.s.today}`);
  await nap(2300); say('fine'); x = await W.after('/api/chat', { text: 'Are you back?' }); check(x.all === 'Right as rain, love.' && !x.m[0].own && !/allowance/.test(x.s.brain), 'when Gemini answers again, so does she, without a restart', x.all);
}
let kids = [], DATA = null;
(async () => {
  await new Promise(ok => gemini.listen(GP, '127.0.0.1', ok));
  if (!LIVE) {
    await asksOnce(); herNotes();
    DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'no-ai-')); const env = { ...process.env, PORT: P, PRIVATE_PORT: P + 1, SHOP_PORT: P + 2, DORIS_DATA: DATA, DORIS_OFFLINE: '1', DORIS_LATE_ROUND: '0', DORIS_PACE_MS: '1', DORIS_HANDS: `http://127.0.0.1:${GP + 1000}`, FAKE_PORT: GP + 1000, FAKE_DELAY: '20' };
    kids = ['test-fake-hands.js', 'server.js'].map(f => spawn(process.execPath, [path.join(__dirname, f)], { env, stdio: process.env.SHOW ? 'inherit' : 'ignore' }));
  }
  if (!LIVE) await runsOut();
  await visitors();
})().catch(e => { check(false, 'the test itself', e.stack); }).finally(() => {
  const bad = checks.filter(x => !x).length; console.log(`RESULT no-ai ${bad ? 'FAIL' : 'PASS'} (${checks.length - bad} of ${checks.length})`); kids.forEach(k => k.kill()); if (DATA) fs.rmSync(DATA, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
});
