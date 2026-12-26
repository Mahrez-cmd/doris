// Tests the daily limits and that visitors can't see each other's things, against a separate test copy of the
// front desk (own data folder and ports, rules-only stand-in, so no AI is used):
//   DORIS_DATA=/tmp/limtest PORT=8095 SHOP_PORT=8096 PRIVATE_PORT=8097 DORIS_DAILY=1 DORIS_QUESTIONS=2 DORIS_STANDIN=1 node desk/server.js
//   node desk/test-limits.js
'use strict';
const DESK = process.env.DESK || 'http://127.0.0.1:8095', PRIV = process.env.PRIV || 'http://127.0.0.1:8097';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
let fails = 0; const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
async function person() {
  const r = await fetch(DESK + '/', { redirect: 'manual' }); const cookie = r.headers.get('set-cookie').split(';')[0];
  const api = async (p, b, extra = {}) => fetch(DESK + p, { method: b ? 'POST' : 'GET', redirect: 'manual', headers: { 'content-type': 'application/json', cookie, ...extra }, body: b && JSON.stringify(b) });
  const st = await (await api('/api/state')).json();
  return { cookie, vid: st.vid, api, state: async () => (await api('/api/state')).json() };
}
const texts = s => s.messages.map(m => `${m.from}: ${m.text}`);
(async () => {
  const A = await person(), B = await person(), C = await person();
  check(new Set([A.vid, B.vid, C.vid]).size === 3, 'three visitors get three different keys');
  const before = (await A.state()).today; console.log('visits counted today before:', before, 'limit:', (await A.state()).limits.visitsPerDay);
  await A.api('/api/go', {}); await nap(300); await B.api('/api/go', {});
  let s; for (let i = 0; i < 200; i++) { s = await A.state(); if (s.visit?.outcome && !s.busy) break; await nap(1500); }
  console.log('A\'s visit ended:', s.visit?.outcome, 'steps', s.visit?.steps.length);
  check(!!s.visit?.outcome, 'visit 1 of 1 ran');
  await nap(2000);
  const b = await B.state();
  check(!b.visit && texts(b).some(t => /all the shopping she's allowed today \(1 visits\)/.test(t)), 'visit 2 (queued behind visit 1) was refused at the limit');
  await C.api('/api/go', {}); await nap(1500);
  const c = await C.state();
  check(!c.visit && texts(c).some(t => /allowed today/.test(t)), 'a later visit is refused straight away');
  check((await A.state()).today === before + 1, `only the visit that ran was counted (${(await A.state()).today})`);
  console.log('B sees:', JSON.stringify(texts(b)));

  // nobody sees anyone else's things
  const a = await A.state();
  check(!texts(b).some(t => texts(a).filter(x => x.startsWith('doris:')).includes(t)), "B's chat has none of Doris's words to A");
  const shotPath = a.visit.steps.find(x => x.shot)?.shot;
  check(!!shotPath && (await A.api('/api/shot/' + shotPath)).status === 200, "A can open A's own screenshot");
  check((await B.api('/api/shot/' + shotPath)).status === 404, "B can't open A's screenshot");
  const sh = await B.api(`/shop/v/${A.vid}/`); check(sh.status === 303 && sh.headers.get('location') === `/shop/v/${B.vid}/`, "B asking for A's shop is sent to B's own");
  const kp = await B.api(`/shop/v/${A.vid}/keeper`); check(kp.status === 303, "B can't open A's shopkeeper panel");
  await B.api('/api/keeper', { fix: 'phone', on: true });
  check((await A.state()).fixes.phone === false && (await B.state()).fixes.phone === true, "B's switch changes only B's shop");
  await B.api('/api/chat', { text: `Hi Doris, please try my shop: ${DESK}/shop/v/${A.vid}/` }); await nap(800);
  check(texts(await B.state()).some(t => /only visits the Jolly Jumpers shop shown on this page/.test(t)), "B can't send Doris to A's shop");

  // the private doors aren't on the public port, and need the token
  for (const p of ['/api/revisit', '/api/record-next', '/revisit', '/record-next']) check((await A.api(p, { vid: A.vid })).status === 404, `public port has no ${p}`);
  check((await fetch(PRIV + '/revisit', { method: 'POST', body: JSON.stringify({ vid: A.vid }) })).status === 403, 'private door refuses without the token');
  check((await fetch(PRIV + '/revisit', { method: 'POST', headers: { 'x-revisit-token': 'x'.repeat(48) }, body: JSON.stringify({ vid: A.vid }) })).status === 403, 'private door refuses a wrong token');

  // questions: limit 2 a day for everyone in this test
  for (const q of ['What did you see?', 'Why?', 'And then?']) { await C.api('/api/chat', { text: q }); await nap(1200); }
  const qs = texts(await C.state());
  check(qs.filter(t => t.startsWith('standin:')).length === 2 && qs.some(t => /answered all the questions she's allowed today/.test(t)), 'third question of the day is refused at a limit of 2');
  // voice and memory: switched off cleanly while their connectors aren't there
  const sv = await A.state();
  if (!sv.voice) {
    check(sv.voice === false, 'voice is reported off');
    const firstDoris = (await A.state()).messages; // all of A's messages so far are in the earlier states
    check((await A.api('/api/voice/1.mp3')).status === 404, "a line that isn't Doris's own can't be spoken");
  } else console.log('voice is on: tested separately');
  check((await B.api('/api/voice/999999.mp3')).status === 404, 'a line that does not exist cannot be spoken');
  // site tests (run the test copy with DORIS_TESTS=1): their own limit, private addresses refused, proof per visitor
  if (process.env.SITE_TESTS) {
    for (const bad of ['http://127.0.0.1:8080/', 'http://169.254.169.254/latest/meta-data', 'http://shop--doris-front-desk.sprite.internal/', 'http://[::1]/', 'http://localtest.me/']) {
      await A.api('/api/chat', { text: `Please test my site ${bad}` }); await nap(1500);
    }
    const sa = await A.state(); const refusals = texts(sa).filter(t => /can't test that address|only visits the Jolly Jumpers shop/.test(t)).length;
    check(refusals === 5 && !sa.messages.some(m => m.proof) && !texts(sa).some(t => /tied a knot/.test(t)), `private and internal addresses are refused, with no proof code and no test (${refusals} of 5)`);
    await A.api('/api/chat', { text: 'Please test https://example.com/' }); await B.api('/api/chat', { text: 'Please test https://example.com/' }); await nap(4000);
    const codeOf = st => (st.messages.find(m => m.proof)?.proof || {}).code;
    const ca = codeOf(await A.state()), cb = codeOf(await B.state());
    check(!!ca && !!cb && ca !== cb, 'an unproven site is not tested, and each visitor gets their own proof code');
    check(!texts(await B.state()).some(t => t.includes(ca)), "B never sees A's proof code");
    const visitsBefore = (await A.state()).today;
    await A.api('/api/test-demo', {});
    let st; for (let i = 0; i < 300; i++) { st = await A.state(); if (texts(st).some(t => /report \(PDF|could not be made|Box said no|Something broke/.test(t)) && !st.busy) break; await nap(2000); }
    check(texts(st).some(t => /worst first|no problems/.test(t)), 'the one-press site test ran');
    check((await A.state()).today === visitsBefore, 'a site test does not use up the shopping visits');
    await B.api('/api/test-demo', {}); await nap(2500);
    check(texts(await B.state()).some(t => /all the site tests she can do today \(1\)/.test(t)), 'the next site test is refused at the daily site-test limit');
    check(!texts(await B.state()).some(t => /worst first|tied a knot/.test(t)), "B sees nothing of A's site test");
    await B.api('/api/chat', { text: 'I have fixed it. Check again please!' }); await nap(2500);
    check(!texts(await B.state()).some(t => /checking .* again/i.test(t)), "B can't recheck A's site test");
  }
  console.log(fails ? `RESULT limits FAIL (${fails})` : 'RESULT limits PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
