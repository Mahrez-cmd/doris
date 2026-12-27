// What Doris says when Gemini can't be asked: its free allowance is used up, or it isn't answering.
// Every line here is written by this program from her own records (her last test, her diary, her last shopping visit).
// She says that she can't chat, and never makes anything up to fill the gap.
'use strict';
const { day } = require('./letter');

const CANT = {
  allowance: "I can't chat properly just now, love. The free AI I talk with has used up its allowance for now.",
  busy: "I can't chat properly just now, love. The AI I talk with isn't answering.",
};
const WHY = { allowance: 'the free AI she picks her steps with has used up its allowance for now', busy: "the AI she picks her steps with isn't answering just now" };
const shut = why => `Doris can't go shopping just now: ${WHY[why] || WHY.busy}. Testing a website, checking it again and her morning visits carry on without it.`;
const stopped = (why, steps) => steps ? `Doris had to stop after ${steps} step${steps === 1 ? '' : 's'}: ${WHY[why] || WHY.busy}. It isn't the shop's fault. Send her again later.` : shut(why);
const ABOUT = "I'm Doris. Give me a link to your own website and I'll go round it, try its form the awkward ways and write you a list, worst first. After that I can pop by every morning, and I only write when something new breaks.";

const STOP = new Set('about after again also anything because been before being could does doing doris down each else ever every from have having here into just know like look made make more most much need only other over please really said same should site some something still tell than that their them then there these they thing things this those today told very want website well went were what when where which while will with work would your page pages problem problems find found wrong broken'.split(' '));
const wordsOf = t => new Set((String(t).toLowerCase().match(/[a-zà-ž]{4,}/g) || []).filter(w => !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')));
const full = p => `${p.what}. Where: ${p.where === '/' ? 'the front page' : p.where}. To see it: ${p.repeat}.`;
const count = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const some = (list, n = 3) => list.slice(0, n).map((p, i) => `${i + 1}. ${p.what} (${p.where === '/' ? 'the front page' : p.where})`).join('\n') + (list.length > n ? `\nThere ${list.length - n === 1 ? 'is 1 more' : `are ${list.length - n} more`} on my list.` : '');

// t: { host, recheck, problems, fine, fixed }   problems: worst first, still wrong at her newest look
function fromTest(q, t) {
  const ps = t.problems, isPhone = p => p.phone || /^phone-/.test(p.key || '');
  if (/\b(worst|first|most|important|serious|urgent|start with|priority)\b/i.test(q) && ps.length) return `The worst thing on ${t.host}: ${full(ps[0])}`;
  if (/\b(phones?|mobiles?|small screen)\b/i.test(q)) { const l = ps.filter(isPhone); return l.length ? `On a phone, ${t.host} had ${count(l.length, 'problem')}:\n${some(l)}` : `I wrote down nothing wrong with ${t.host} at phone size.`; }
  if (t.recheck && /\b(fixed|mended|sorted|better|gone)\b/i.test(q)) return `When I checked ${t.host} again, ${count(t.fixed.length, 'thing was', 'things were')} fixed and ${count(ps.length, 'wasn\'t', 'weren\'t')}.${ps.length ? `\nStill to do:\n${some(ps)}` : ''}`;
  if (/\b(fine|good|worked|works|pass(ed)?|right|okay?)\b/i.test(q) && t.fine.length) return `These worked fine on ${t.host}: ${t.fine.map(f => f.toLowerCase()).join(', ')}.`;
  const asked = wordsOf(q); let best = null, top = 0;
  for (const p of ps) { const w = wordsOf(`${p.what} ${p.where} ${p.repeat}`), n = [...asked].filter(x => w.has(x)).length; if (n > top) { top = n; best = p; } }
  if (best) return full(best);
  return ps.length ? `I found ${count(ps.length, 'problem')} on ${t.host}, worst first:\n${some(ps)}` : `I found no problems on ${t.host} that I could show you again.`;
}
// n: from the morning visits: { site, on, mornings, last: { at, line }, broken: [{ what, where }], demo: { broke, found, headline } }
function fromMornings(q, n) {
  const out = [];
  if (n.demo) out.push(`I've just been round Snip & Style, our sample site, on a visit started by hand. What was broken on purpose: ${n.demo.broke.charAt(0).toLowerCase() + n.demo.broke.slice(1)}. ${n.demo.found ? `I found it: ${n.demo.headline.charAt(0).toLowerCase() + n.demo.headline.slice(1)}.` : 'I missed it.'}`);
  if (n.site && !(n.demo && /\b(snip|sample|break|broke)\b/i.test(q))) {
    out.push(`I ${n.on ? 'look' : 'used to look'} after ${n.site}: ${count(n.mornings, 'morning')} so far.${n.last ? ` My last visit, on ${day(n.last.at)}: ${n.last.line}` : ''}`);
    if (n.broken.length) out.push(`Wrong when I last looked:\n${some(n.broken)}`);
  }
  return out.join('\n');
}
function fromShop(q, v) {
  if (!v || !v.steps) return ABOUT;
  const n = v.steps.length, seen = (v.notes || []).filter(x => /^On \//.test(x)).slice(-2);
  const end = v.outcome === 'stuck' ? `I got stuck in the jumper shop after ${count(n, 'step')}. ${v.complaint}` : v.outcome === 'done' ? `I bought a jumper there, in ${count(n, 'step')}.${v.proof ? ` The page said: "${v.proof}"` : ''}` : `I stopped after ${count(n, 'step')} in the jumper shop.`;
  return seen.length && /\b(notice|noticed|confus\w*|price|think|thought|odd|strange)\b/i.test(q) ? `${end}\nWhat I wrote down on the way:\n${seen.map(x => `- ${x}`).join('\n')}` : end;
}
const chatty = q => /^\s*(hi|hiya|hello|hey|morning|good (morning|afternoon|evening)|ta|thanks|thank you|bye)\b[^?]{0,20}$/i.test(q) || /\b(who are you|what (do|can) you do|what are you|how does this work|help me)\b/i.test(q);

// The whole answer: that she can't chat, then what her notes say.
function answer(q, why, { test, mornings, shop } = {}) {
  const has = test || mornings?.site || mornings?.demo || shop;
  if (chatty(q) || !has) return `${CANT[why] || CANT.busy}\n${ABOUT}`;
  const early = mornings && (mornings.site || mornings.demo) && (!test || /\b(morning|yesterday|diary|letter|last (visit|time)|every day|new|snip|sample)\b/i.test(q));
  return `${CANT[why] || CANT.busy} This is from my notes.\n${early ? fromMornings(q, mornings) : test ? fromTest(q, test) : fromShop(q, shop)}`;
}
module.exports = { answer, shut, stopped, fromTest, fromMornings, fromShop, ABOUT };
