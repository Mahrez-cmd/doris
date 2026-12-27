// Tests Doris's hands end to end: save in the middle of a form, move on, rewind the whole computer,
// wait for a new boot, reopen and replay, and check she is exactly where she was. Runs on the front desk.
'use strict';
const HANDS = process.env.DORIS_HANDS || 'http://hands--mcp-doris-computer.sprite.internal';
const SHOP = process.env.DORIS_SHOP || 'http://shop--doris-front-desk.sprite.internal';
const KEY = 'handstest' + Date.now().toString(36);
const call = async (route, body, ms = 180000) => (await fetch(HANDS + route, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...require('./hands-key').header() }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) })).json();
let fails = 0; const check = (what, ok, saw) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${saw !== undefined ? `  (saw: ${saw})` : ''}`); if (!ok) fails++; };
const el = (look, kind, re) => look.elements.find(e => e.kind === kind && re.test(e.label || ''));
const act = async (look, kind, re, how, text) => { const e = el(look, kind, re); const r = await call('/act', { kind: how, ref: e.ref, text }); if (!r.ok) throw new Error(r.error); return r.look; };

(async () => {
  try {
    let look = (await call('/open', { url: `${SHOP}/v/${KEY}/p/sprout-sensation`, profile: KEY })).look;
    look = await act(look, 'dropdown', /Size/, 'select', 'L');
    look = await act(look, 'button', /Add to basket/, 'click');
    look = await act(look, 'link', /^Checkout$/, 'click');
    look = await act(look, 'text box', /Full name/, 'type', 'Saved Before');
    look = await act(look, 'text box', /Town/, 'type', 'Rewindton');
    const t0 = Date.now(); const s = await call('/save', { comment: `${KEY}-s1` });
    check('save made from inside, browser reopened and her typing replayed', s.ok && el(s.look, 'text box', /Full name/).value === 'Saved Before', s.ok ? `${s.id} in ${s.ms}ms, total ${Date.now() - t0}ms` : s.error);
    const savedHash = s.look.hash, savedAddress = s.look.address;
    look = await act(s.look, 'text box', /Full name/, 'type', 'Changed After');
    look = await act(look, 'link', /Basket/, 'click');
    look = await act(look, 'button', /Remove/, 'click');
    check('after the save she moved on and emptied the basket', /basket is empty/i.test(look.text));
    const before = await call('/status');
    const r = await call('/rewind', { to: s.id }); check('rewind accepted', r.ok, r.error || r.rewinding);
    const tr = Date.now(); let st = null;
    for (let i = 0; i < 120 && !st; i++) { await new Promise(ok => setTimeout(ok, 1000)); const x = await call('/status', undefined, 5000).catch(() => null); if (x?.ok && x.boot !== before.boot) st = x; }
    check('the computer came back with a new boot id', !!st, st ? `${before.boot.slice(0, 8)} -> ${st.boot.slice(0, 8)} after ${Date.now() - tr}ms` : 'no answer');
    const back = await call('/resume', { url: s.url ? s.url : SHOP + savedAddress, steps: s.steps, profile: KEY });
    check('she reopened the same page', back.ok && back.look.address === savedAddress, back.look?.address);
    check('her typing is back exactly as at the save', back.look.hash === savedHash, `${el(back.look, 'text box', /Full name/)?.value} / ${el(back.look, 'text box', /Town/)?.value}`);
    look = await act(back.look, 'link', /Basket/, 'click');
    check('the basket is full again (her browser went back, not just the page)', /Sprout Sensation, size L/.test(look.text));
    console.log(`TIMES save ${s.ms}ms, rewind until usable ${Date.now() - tr}ms`);
    const f = await call('/forget', { id: s.id }); check('she deleted her own save afterwards', f.ok, f.error);
    const g = await call('/forget', { id: 'v1' }); check('she refuses to delete a save that is not hers (day 1 v1)', !g.ok, g.error);
  } catch (e) { console.log('ERROR', e.message); fails++; }
  await call('/close', {}).catch(() => {});
  console.log(fails ? `RESULT hands FAIL (${fails})` : 'RESULT hands PASS'); process.exit(fails ? 1 : 0);
})();
