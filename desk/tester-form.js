// Which form on a page Doris tries, and how she fills it. One form at a time: its own boxes and its own button,
// never boxes from one form and a button from another (a search box in the header is not part of a booking form).
// Her promises, kept here: she never presses a button that pays, orders, deletes or cancels, never presses a button
// just because it is the last one, never types in a card box, and leaves any form with a card box or password alone.
'use strict';

const NEVER = /\b(pay|payment|buy|purchase|order|checkout|check out|delete|remove|cancel|unsubscribe|close (my |your )?account|deactivate|terminate|donate|log ?out|sign ?out)\b/i;
const SEND = /\b(book|submit|send|sign ?up|register|join|continue|save|reserve|request|enquire|apply|subscribe|contact|get in touch|next|confirm|go)\b/i;
const PAGING = /^\s*(next|previous|prev|more|search|go|find|filter|[‹›«»<>←→]+|\d+)\s*$/i;
const OPTIONAL_TICK = /newsletter|marketing|offers|promotion|partners|third part|special deals/i;
const PLACEHOLDER = /^\s*$|^\s*[-–—]+|choose|select|pick|please|^\s*\(/i;

// Returns { boxes, ticks, radios, dropdowns, button, card, login, reason } for the best form on the page, or null.
function pickForm(look) {
  const groups = new Map();
  for (const e of look.elements || []) { const k = e.form ?? -1; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  let best = null;
  for (const [k, els] of groups) {
    const boxes = els.filter(e => e.kind === 'text box' && !e.search && !e.secret && !e.card && e.type !== 'file');
    if (!boxes.length) continue;
    const card = els.some(e => e.card), login = els.some(e => e.secret);
    // "Next" can be a form's own send button (step 1 of 2); outside a form it is paging through results
    const buttons = els.filter(e => e.kind === 'button' && ((k !== -1 && e.submit) || !PAGING.test(e.label || '')));
    // a form's own send button: a submit button with a sending word, or its only safe submit button; outside a
    // <form> (a page built with scripts) only a button with a sending word. Never one that pays, orders, deletes or cancels.
    const safe = buttons.filter(b => !NEVER.test(b.label || ''));
    let button = safe.find(b => b.submit && SEND.test(b.label || '')) || safe.find(b => SEND.test(b.label || ''));
    if (!button && k !== -1) { const subs = safe.filter(b => b.submit); if (subs.length === 1) button = subs[0]; }
    const refused = !button && buttons.find(b => NEVER.test(b.label || ''));
    const f = { form: k, boxes, button: button || null, card, login,
      ticks: els.filter(e => e.kind === 'checkbox'), radios: els.filter(e => e.kind === 'radio'), dropdowns: els.filter(e => e.kind === 'dropdown'),
      reason: card ? 'it asks for card details, which she leaves alone' : login ? 'it asks for a password, so she stops there' : !button ? (refused ? `its only button says "${refused.label}", which she never presses` : 'it has no button she could tell sends it') : null };
    const score = boxes.length + (button ? 100 : 0) - (k === -1 ? 0.5 : 0);   // a real <form> wins a tie
    if (!best || score > best.score) best = { ...f, score };
  }
  return best;
}
const isForm = look => { const f = pickForm(look); return !!(f && f.button && !f.card && !f.login); };

// Made-up values that fit each box's type and limits.
const pad = n => String(n).padStart(2, '0');
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function inLimits(v, box) { if (box.min && v < box.min) v = box.min; if (box.max && v > box.max) v = box.max; return v; }
function valueFor(box, tryId, n, { LONG, ACCENTED }) {
  const l = (box.label || '').toLowerCase(), t = box.type || 'text';
  const day = new Date(Date.now() + 21 * 864e5);
  if (t === 'date') return inLimits(isoDay(day), box);
  if (t === 'datetime-local') return inLimits(`${isoDay(day)}T10:30`, box);
  if (t === 'time') return inLimits('10:30', box);
  if (t === 'month') return inLimits(isoDay(day).slice(0, 7), box);
  if (t === 'week') return null;                      // rare, and there is no sensible guess: left as it is
  if (t === 'number') { let v = box.min ? Number(box.min) : 2; if (box.max && v > Number(box.max)) v = Number(box.max); return String(v); }
  if (t === 'range' || t === 'color') return null;   // already has a value
  if (t === 'email' || /e-?mail/.test(l)) return tryId === 'email' ? 'not-an-email' : `doris.tinselworth+t${n}@example.com`;
  if (t === 'tel' || /phone|mobile|tel/.test(l)) return '07700 900123';
  if (t === 'url' || /website|web address|url/.test(l)) return 'https://example.com';
  if (/name/.test(l)) return tryId === 'long' ? LONG.trim() : tryId === 'accents' ? ACCENTED : 'Doris Tinselworth';
  if (/post ?code|zip/.test(l)) return 'SN0 1WY';
  if (/town|city/.test(l)) return 'Snowbury';
  if (/address/.test(l)) return '12 Holly Lane';
  return tryId === 'long' ? LONG.trim() : 'Testing, testing';
}

module.exports = { pickForm, isForm, valueFor, NEVER, SEND, PAGING, OPTIONAL_TICK, PLACEHOLDER };
