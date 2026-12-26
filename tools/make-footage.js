// Builds footage/ for the film from one real recorded run (desk/record-run.js), in the shape the film asked for.
// Usage: node tools/make-footage.js <pulled footage dir> <visit.json> <out dir>
// Doris's words ("says") come from the model's raw replies, word for word: nothing is fixed or shortened.
// Private values (the visitor's key, connector and Sprite addresses) are replaced before anything is written.
'use strict';
const fs = require('fs'), path = require('path');
const [src, visitF, out] = process.argv.slice(2);
const v = JSON.parse(fs.readFileSync(visitF, 'utf8'));
const chatRec = JSON.parse(fs.readFileSync(path.join(src, 'chat.json'), 'utf8'));
const LIVE = 'https://doris-front-desk-calqa.sprites.app';
const scrub = t => String(t).split(v.vid).join('VISITOR')
  .replace(/http:\/\/sprite\.internal\/v1\/gateway\/[\w/-]+/g, 'CONNECTOR')
  .replace(/https?:\/\/[\w.-]*\.sprites\.app[^\s"]*/g, 'SPRITE-URL')
  .replace(/https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/g, '')
  .replace(/https?:\/\/[\w-]+--[\w-]+\.sprite\.internal/g, '')
  .replace(/[\w-]+--[\w-]+\.sprite\.internal/g, 'THE-SHOP');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

const ICONS = [[/\/checkout\/review/, 'gift'], [/\/checkout\/delivery/, 'van'], [/\/checkout\/details/, 'form'], [/\/basket/, 'basket'], [/\/p\//, 'jumper'], [/.*/, 'shop']];
const page = a => String(a || '').replace(/^\/v\/[\w-]+/, '') || '/';
const icon = a => ICONS.find(([re]) => re.test(page(a)))[1];
const replies = v.calls.filter(c => c.by === 'gemini' && c.prompt).map(c => JSON.parse(c.reply));
const firstGo = (v.earlier || [])[0];
const kept = firstGo ? v.steps.slice(0, firstGo.steps[0].n - 1) : v.steps;
const second = firstGo ? v.steps.slice(kept.length) : [];
const order = [...kept.map(s => ({ s, go: 1 })), ...(firstGo ? firstGo.steps.map(s => ({ s, go: 1 })) : []), ...(firstGo ? [{ final: 'stuck', go: 1 }] : []), ...second.map(s => ({ s, go: 2 })), { final: v.outcome, go: firstGo ? 2 : 1 }];
const finals = v.recFinal || [];
let ri = 0, mismatch = 0, hookSeen = false;
const steps = [];
const copy = (from, to) => { if (!from) return null; const f = path.join(src, from); if (!fs.existsSync(f)) return null; fs.copyFileSync(f, path.join(out, to)); return to; };
const said = r => (r && typeof r.say === 'string' && r.say !== '') ? r.say : undefined;
const nn = n => String(n).padStart(2, '0');

// 1: opening the shop
steps.push({ n: 1, part: 'shop', icon: 'shop', do: 'open', what: 'Opened the shop', at: v.recOpen?.at || v.started, box: null, save: null, before: null, after: copy(v.recOpen?.after, 's01-after.png') });
for (const o of order) {
  const n = steps.length + 1, r = replies[ri++];
  if (o.final) {
    const f = finals.find(x => x.kind === o.final && !x.used); if (f) f.used = true;
    steps.push({ n, part: o.go === 1 ? 'hook' : 'through', icon: o.final === 'done' ? 'gift' : 'form', do: o.final, what: o.final === 'stuck' ? 'Said she was stuck' : o.final === 'done' ? 'Saw her order confirmed' : o.final,
      at: f?.at || null, box: null, save: null, before: null, after: copy(f?.png, `s${nn(n)}-after.png`), says: said(r), complaint: r?.complaint || undefined, proof: o.final === 'done' ? v.proof : undefined });
    continue;
  }
  const s = o.s;
  if (r && (r.say || '') !== (s.say || '')) mismatch++;
  const nothing = s.action.kind === 'click' && !s.changed && !s.navigated && !s.error;
  if (o.go === 1 && nothing) hookSeen = true;
  const part = o.go === 2 ? 'through' : nothing ? 'hook' : hookSeen ? 'hook' : 'shop';
  const k = s.action.kind, lab = s.label ? `“${s.label}”` : 'a box with no label';
  const what = k === 'type' ? `Typed “${s.action.text}” into ${lab}` : k === 'select' ? `Chose “${s.action.text}” for ${lab}` : k === 'check' ? `Ticked ${lab}` : k === 'wait' ? 'Waited and looked again'
    : k === 'done' ? 'Said the order was done (turned down: her proof was not on the screen)' : `${s.kind === 'link' ? 'Clicked' : 'Pressed'} ${lab}`;
  steps.push({ n, part, icon: icon(s.address), do: k, what, at: s.at || null, box: s.rec?.box || null, save: s.rec?.save || null,
    before: copy(s.rec?.before, `s${nn(n)}-before.png`), after: copy(s.rec?.after, `s${nn(n)}-after.png`), result: s.error ? 'failed' : s.navigated ? 'new page' : s.changed ? 'page changed' : 'nothing changed', says: said(r) });
}

const chat = chatRec.chat.map(c => ({ part: c.part, who: c.who, text: scrub(c.text), shot: copy(c.shot, c.shot), ...(c.note ? { note: c.note } : {}) }));
const keeper = { before: copy(chatRec.keeper.before, 'keeper-before.png'), after: copy(chatRec.keeper.after, 'keeper-after.png'), box: chatRec.keeper.box, scale: 3 };
const rw = v.rewinds.at(-1);
const rewind = rw ? { asked: rw.asked, back: rw.back, seconds: Math.round(rw.ms / 100) / 10, bootBefore: rw.bootBefore, bootAfter: rw.bootAfter, basket: rw.basket, onShopPage: rw.onShop, detailsBack: rw.valuesBack,
  measured: 'from when the front desk asked for the rewind until she was back on her page with her details filled in again, as checked by the program', raw: 'rewind.txt' } : null;
if (fs.existsSync(path.join(src, 'rewind.txt'))) fs.writeFileSync(path.join(out, 'rewind.txt'), scrub(fs.readFileSync(path.join(src, 'rewind.txt'), 'utf8')));
// her voice: the audio of each line she said, with the exact line (from the chat, which the server spoke)
const voice = (chatRec.voice || []).map(x => ({ file: copy(x.file, x.file), text: x.text, at: x.at, ...(x.error ? { error: x.error } : {}) }));
// her memory: what the server recorded, and the pictures of the moments in the chat
const mems = v.memories || [];
const memShot = part => chat.find(c => c.part === part)?.shot || null;
const memory = mems.length ? {
  recognised: mems[0].matched ? { count: mems[0].count, page: mems[0].page, said: chat.find(c => c.part === 'memory')?.text || null, shot: memShot('memory'), lastAt: mems[0].lastAt, bestScore: mems[0].best, threshold: mems[0].threshold } : null,
  keptAfterRewind: mems[0].afterRewind ? { found: mems[0].afterRewind.found, savedAt: mems[0].afterRewind.at, checkedAt: mems[0].afterRewind.checkedAt, said: chat.find(c => c.part === 'memory-kept')?.text || null, shot: memShot('memory-kept') } : null,
  where: 'Pinecone (index doris-memory), outside her computer, so a rewind does not erase it',
} : null;
const reportOut = { pdf: copy(chatRec.report, 'report.pdf'), picture: copy('report.png', 'report.png'), savedInBox: !!chatRec.boxed,
  note: 'report.pdf is the same file that was saved in Box. report.png is a picture of that report made from the same log, not a screenshot of Box: Box does not let its own preview be fetched through the connector.' };
const knit = [{ icon: 'shop' }, ...v.saves.map(s => ({ icon: icon(s.address) }))];
const to = rw ? v.saves.findIndex(s => s.id === rw.to) : -1;
const run = {
  scale: 3, chatScale: 4,
  recorded: v.started, brain: `Gemini ${replies.length ? v.calls.find(c => c.model)?.model : ''} via a Fly.io Sprites connector`,
  firstGo: chatRec.firstGo, outcome: v.outcome,
  steps, chat, keeper, rewind, knit, voice, memory, report: reportOut,
  stuckSquare: to >= 0 ? to + 1 : null,
  box: !!(v.box && v.box.ok) || !!chatRec.boxed,
  links: { live: LIVE, code: 'https://github.com/Mahrez-cmd/doris' },
  notes: [],
  check: { modelReplies: replies.length, repliesUsed: ri, saysDifferFromRecord: mismatch },
};
fs.writeFileSync(path.join(out, 'run.json'), scrub(JSON.stringify(run, null, 1)).replace('"live": "SPRITE-URL"', `"live": "${LIVE}"`) + '\n');
console.log(`voice ${voice.filter(x => x.file).length}/${voice.length}, memory recognised ${!!memory?.recognised} (${memory?.recognised?.count}), kept after rewind ${memory?.keptAfterRewind?.found}, report ${!!reportOut.pdf}/${!!reportOut.picture} in Box ${reportOut.savedInBox}`);
console.log(`steps ${steps.length} (with words ${steps.filter(s => s.says).length}), chat ${chat.length}, rewind ${rewind?.seconds}s, knit ${knit.length}, stuckSquare ${run.stuckSquare}, box ${run.box}, replies ${replies.length}/${ri}, mismatches ${mismatch}`);
