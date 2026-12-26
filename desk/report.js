// One readable report per visit, made only from that visit's log, saved as a PDF next to its screenshots in Box.
// It never includes anything the visitor typed: no chat, no questions, no answers to questions.
'use strict';
const fs = require('fs'), path = require('path');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const page = a => String(a || '').replace(/^\/v\/[\w-]+/, '').replace(/[?#].*$/, '') || '/';
const NAMES = { '/': 'the shop front', '/basket': 'the basket', '/checkout/details': 'Your details', '/checkout/delivery': 'Delivery', '/checkout/review': 'Review and pay' };
const where = a => NAMES[page(a)] || (page(a).startsWith('/p/') ? 'a jumper page' : page(a));
const time = iso => iso ? new Date(iso).toISOString().slice(11, 19) + ' UTC' : '';
const secs = (a, b) => a && b ? ((new Date(b) - new Date(a)) / 1000).toFixed(1) + ' s' : '';
const FIXNAMES = { phone: 'Label the phone field and say what is missing', delivery: 'Show the delivery price before the last step', confirm: 'Show the order confirmation' };

function what(s, next) {
  const k = s.action?.kind, lab = s.label ? `“${s.label}”` : 'a box with no label';
  const did = k === 'type' ? `Typed “${s.action.text}” into ${lab}` : k === 'select' ? `Chose “${s.action.text}” for ${lab}` : k === 'check' ? `Ticked ${lab}`
    : k === 'wait' ? 'Waited and looked again' : k === 'done' ? 'Said the order was done (turned down: her proof was not on the screen)' : `${s.kind === 'link' ? 'Clicked' : 'Pressed'} ${lab}`;
  const res = s.error ? 'did not work' : s.navigated ? (next ? `went to ${where(next)}` : 'went to a new page') : s.changed ? 'the page changed' : 'nothing changed';
  return { did, res };
}
function img(dir, name) {
  if (!name) return '';
  const f = path.join(dir, name); if (!fs.existsSync(f)) return '';
  return `<img src="data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}" alt="What Doris saw">`;
}
function stepsTable(steps, after) {
  return `<table><tr><th>#</th><th>On</th><th>What she did</th><th>What happened</th><th>What she said</th></tr>${steps.map((s, i) => { const w = what(s, steps[i + 1]?.address || after);
    return `<tr><td>${s.n}</td><td>${esc(where(s.address))}</td><td>${esc(w.did)}</td><td>${esc(w.res)}</td><td class="say">${esc(s.say || '')}</td></tr>`; }).join('')}</table>`;
}

function build(v, shotsDir) {
  const first = (v.earlier || [])[0];
  const kept = first ? v.steps.slice(0, first.steps[0].n - 1) : v.steps;
  const firstSteps = first ? kept.concat(first.steps) : v.steps;
  const after = first ? v.steps.slice(kept.length) : [];
  const rw = (v.rewinds || []).at(-1);
  const stuck = first ? { complaint: first.complaint, shot: first.finalShot, at: first.steps.at(-1)?.at } : v.outcome === 'stuck' ? { complaint: v.complaint, shot: v.finalShot, at: v.steps.at(-1)?.at } : null;
  const fixed = v.fixesAtRetry && v.fixesAtStart ? Object.keys(v.fixesAtRetry).filter(k => v.fixesAtRetry[k] && !v.fixesAtStart[k]) : [];
  const outcome = v.outcome === 'done' ? (first ? 'Stuck at first. After the fix and a rewind, she ordered.' : 'She ordered without getting stuck.')
    : v.outcome === 'stuck' ? 'She got stuck and is waiting for a fix.' : `Ended: ${v.outcome || 'still going'}.`;
  const mem = v.memory?.matched ? `<p class="mem">She recognised this problem: ${esc(v.memory.text)}</p>` : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Doris's visit ${esc(v.id)}</title><style>
  body{font:12.5px/1.45 "Trebuchet MS",Verdana,sans-serif;color:#2B1036;margin:28px}
  h1{font:900 26px Georgia,serif;color:#D7193F;margin:0 0 4px} h2{font:900 17px Georgia,serif;color:#0FA3A3;margin:22px 0 6px;border-bottom:3px solid #FFC22E}
  .band{height:10px;background:repeating-linear-gradient(90deg,#FF4D97 0 14px,#FFC22E 14px 28px,#0FA3A3 28px 42px);margin:8px 0 14px;border-radius:4px}
  table{border-collapse:collapse;width:100%} th,td{border:1px solid #d9c7a8;padding:4px 6px;vertical-align:top;text-align:left} th{background:#FFF3E2}
  td.say{font-style:italic} .quote{font-size:15px;font-style:italic;background:#FFF3E2;border-left:6px solid #D7193F;padding:8px 12px;margin:8px 0}
  .mem{background:#e8f6ef;border-left:6px solid #7DBB2C;padding:8px 12px} img{max-width:340px;border:3px solid #2B1036;border-radius:8px;margin:6px 0}
  dl{display:grid;grid-template-columns:200px 1fr;gap:2px 10px;margin:0} dt{font-weight:bold} .small{color:#6b5070;font-size:11px}
  tr,img,.quote{page-break-inside:avoid}</style></head><body>
  <h1>Doris's visit to Jolly Jumpers</h1><div class="small">Visit ${esc(v.id)} · started ${esc(v.started?.slice(0, 10))} ${esc(time(v.started))}${v.returning ? ' · a return visit' : ''}</div><div class="band"></div>
  <p><b>${esc(outcome)}</b></p>
  <h2>What she was asked to do</h2><p>${esc(v.goal)}</p>
  <h2>${first ? 'Her first go' : 'Her steps'}</h2>${stepsTable(firstSteps, first ? first.lastAddress : v.lastLook?.address)}
  ${stuck ? `<h2>Where she got stuck</h2><p>In her own words:</p><div class="quote">${esc(stuck.complaint)}</div>${mem}${img(shotsDir, stuck.shot)}` : ''}
  ${first ? `<h2>The fix and the rewind</h2><dl>
    <dt>What the shopkeeper fixed</dt><dd>${!v.fixesAtRetry ? 'not logged for this visit' : fixed.length ? fixed.map(k => esc(FIXNAMES[k] || k)).join('; ') : 'no switch was changed'}</dd>
    <dt>Rewound to</dt><dd>just before step ${esc(v.saves.find(s => s.id === rw?.to)?.beforeStep ?? '?')} (save ${esc(rw?.to)})</dd>
    <dt>Rewind took</dt><dd>${rw ? (rw.ms / 1000).toFixed(1) + ' s, from the request until she was back on her page with her details filled in' : ''}</dd>
    <dt>Her computer restarted</dt><dd>${rw ? (rw.bootBefore !== rw.bootAfter ? 'yes (a new boot)' : 'no') : ''}</dd>
    <dt>Back on the same page</dt><dd>${rw ? (rw.samePage ? 'yes' : 'no') : ''}</dd>
    <dt>Her details back</dt><dd>${rw ? (rw.valuesBack ? 'yes, all of them' : 'no') : ''}</dd>
    <dt>Basket still full</dt><dd>${rw?.basket === undefined ? 'not checked' : rw.basket ? 'yes' : 'no'}</dd></dl>
    <h2>After the fix</h2>${stepsTable(after, v.lastLook?.address)}` : ''}
  ${v.outcome === 'done' ? `<h2>How it ended</h2><p>The page said: <b>${esc(v.proof || '')}</b></p>${img(shotsDir, v.finalShot)}` : ''}
  <h2>Times</h2><dl><dt>Started</dt><dd>${esc(time(v.started))}</dd>${stuck ? `<dt>Got stuck</dt><dd>${esc(time(stuck.at))} (${esc(secs(v.started, stuck.at))} in)</dd>` : ''}
    ${rw ? `<dt>Rewind asked</dt><dd>${esc(time(rw.asked))}</dd><dt>Back on her page</dt><dd>${esc(time(rw.back))}</dd>` : ''}<dt>Ended</dt><dd>${esc(time(v.ended))} (${esc(secs(v.started, v.ended))} in all)</dd>
    <dt>Steps</dt><dd>${firstSteps.length + after.length}</dd><dt>Brain</dt><dd>${esc(v.calls.find(c => c.model)?.model || 'stand-in (rules only)')}</dd></dl>
  <p class="small">Made from the visit's own log. Doris only uses invented details and pays nothing: Jolly Jumpers is a pretend shop. Nothing the visitor typed is in this report.</p>
  </body></html>`;
  return html;
}

async function pdf(html) {
  const { chromium } = require('playwright');
  const b = await chromium.launch({ channel: 'chromium' });
  try { const p = await b.newPage(); await p.setContent(html, { waitUntil: 'load' }); return await p.pdf({ format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } }); }
  finally { await b.close(); }
}

module.exports = { build, pdf };
