// Doris the tester, part 1: explore a site from one link and collect facts, not opinions.
// She stays on the one site she was given (same address), opens one page at a time at a human pace, and never
// presses buttons while exploring (a button could delete or buy something). Pressing happens only in the form
// tries (tester-core.js), on invented details.
'use strict';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
const SLOW_MS = Number(process.env.DORIS_SLOW_MS || 3000);
const SKIP = /log ?out|sign ?out|delete|remove|cancel|unsubscribe|pay|checkout\/pay|admin|account\/close/i;

const PAGING = /^\s*(next|previous|prev|more|search|go|find|filter|[‹›«»<>←→]+|\d+)\s*$/i;
// a form worth trying: a box that isn't a search box, a button that sends (not paging or searching), and no password
const isForm = look => look.elements.some(e => e.kind === 'text box' && !e.search && !e.secret) && look.elements.some(e => e.kind === 'button' && !PAGING.test(e.label || '')) && !look.elements.some(e => e.secret);
function sameSite(href, origin) { try { const u = new URL(href); return u.origin === origin && /^https?:$/.test(u.protocol); } catch { return false; } }
const tidy = href => { const u = new URL(href); u.hash = ''; return u.href; };

async function explore({ hands, start, profile, site, scope = '', maxPages = 8, phonePages = 3, log = () => {}, record = false }) {
  const origin = new URL(start).origin;
  const queue = [tidy(start)], seen = new Set(queue), pages = [], linksFrom = new Map();
  while (queue.length && pages.length < maxPages) {
    const url = queue.shift();
    const o = await hands('/open', { url, profile, record, site, scope });
    if (!o.ok) { pages.push({ url, path: new URL(url).pathname, error: o.error }); continue; }
    const s = await hands('/survey', {});
    const pic = await hands('/shot', { quality: 90, full: true, places: true }).catch(() => null);   // the page as she saw it
    const p = { url, path: new URL(url).pathname + new URL(url).search, status: o.status, ms: o.ms, title: o.look.title, signals: o.signals || [], facts: s.facts, form: isForm(o.look), jpeg: pic?.jpeg || null, places: pic?.places || null, size: pic?.size || null, login: o.look.elements.some(e => e.secret), png: o.png };
    // a bot check (e.g. "Just a moment…", a challenge page): she is turned away and does not try to get past it
    if ((p.status === 403 || p.status === 503 || p.status === 429) && (/just a moment|verify you are human|checking your browser|attention required/i.test((o.look.title || '') + ' ' + (o.look.text || '').slice(0, 400)) || p.signals.some(x => /challenge-platform|captcha/i.test(x.text)))) {
      p.botCheck = true; pages.push(p); log({ type: 'bot check', path: p.path, status: p.status });
      return { origin, pages, phone: [], linksFrom: {}, notVisited: queue.length, botCheck: { path: p.path, status: p.status } };
    }
    pages.push(p); log({ type: 'page', path: p.path, status: p.status, ms: p.ms });
    if (p.status < 400) for (const l of s.facts.links) {
      if (!sameSite(l.href, origin) || !new URL(l.href).pathname.startsWith(scope) || SKIP.test(l.href) || SKIP.test(l.text)) continue;   // scope: stay inside the part of the site under test
      const h = tidy(l.href); if (!linksFrom.has(h)) linksFrom.set(h, { from: p.path, text: l.text, box: l.box });
      if (!seen.has(h)) { seen.add(h); queue.push(h); }
    }
    await nap(800);   // a human pace
  }
  // No form found? Take the safe road to one, as a shopper would: one "Add to basket", then "Checkout"/"Continue"
  // links or buttons. Never anything that pays, buys, places an order, deletes or cancels.
  if (!pages.some(p => p.form && p.status < 400)) {
    const road = await reachForm({ hands, pages, profile, site, scope, record, log });
    if (road) pages.push(road);
  }
  // phone size: the first few pages that opened
  const phone = [];
  for (const p of pages.filter(p => p.status && p.status < 400).slice(0, phonePages)) {
    await hands('/open', { url: p.url, profile, record, site, scope });
    const s = await hands('/survey', { phone: true });
    phone.push({ path: p.path, facts: s.facts, png: s.png, jpeg: s.jpeg, size: { w: s.facts.scrollWidth, vw: s.facts.width } }); log({ type: 'phone', path: p.path, sideways: s.facts.sideways });
    await nap(800);
  }
  return { origin, pages, phone, linksFrom: Object.fromEntries(linksFrom), notVisited: queue.length };
}

const ADD = /^\s*(add to (basket|cart|bag)|add)\s*$/i, NEXT = /checkout|check out|continue|proceed|next|delivery|your details/i, NEVER = /pay|buy now|place (my |the )?order|confirm order|purchase|delete|remove|cancel|unsubscribe|log ?out|sign ?out/i;
async function reachForm({ hands, pages, profile, site, scope, record, log }) {
  for (const p of pages.filter(p => p.status < 400)) {
    const o = await hands('/open', { url: p.url, profile, record, site, scope }); let look = o.look;
    const add = look.elements.find(e => e.kind === 'button' && ADD.test(e.label || '') && !NEVER.test(e.label || ''));
    if (!add) continue;
    for (const d of look.elements.filter(e => e.kind === 'dropdown' && e.options?.length > 1)) { const r = await hands('/act', { kind: 'select', ref: d.ref, text: d.options.find(x => !/choose|select|pick/i.test(x)) || d.options[1] }); look = r.look || look; }
    const ad = look.elements.find(e => e.kind === 'button' && ADD.test(e.label || ''));
    let r = await hands('/act', { kind: 'click', ref: ad.ref }); look = r.look; const road = [`On ${p.path}, pressed "${ad.label}"`];
    for (let i = 0; i < 4; i++) {
      if (isForm(look)) {
        log({ type: 'form found', path: look.address, road });
        return { url: new URL(look.address, p.url).href, path: look.address, status: 200, ms: 0, title: look.title, signals: [], facts: (await hands('/survey', {})).facts, form: true, road };
      }
      const next = look.elements.find(e => (e.kind === 'link' || e.kind === 'button') && NEXT.test(e.label || '') && !NEVER.test(e.label || ''));
      if (!next) break;
      r = await hands('/act', { kind: 'click', ref: next.ref }); look = r.look; road.push(`pressed "${next.label}"`);
      await nap(600);
    }
    return null;
  }
  return null;
}

// Turn what was seen into problems, worst first. Every problem names the page and how to see it again.
function findings(ex) {
  if (ex.botCheck) return [];   // turned away at the door: nothing about the site itself was seen
  const out = [], add = (severity, key, what, where, repeat, png) => out.push({ severity, key, what, where, repeat, picture: png ? 'data:image/png;base64,' + png : null, seen: 1, tries: 1 });
  for (const p of ex.pages) {
    const from = ex.linksFrom[p.url];
    if (p.error) add(2, `open:${p.path}`, `The page would not open: ${p.error}`, p.path, `Open ${p.path}`);
    else if (p.status >= 500) add(1, `5xx:${p.path}`, `The server failed (${p.status}) on this page`, p.path, `Open ${p.path}`);
    else if (p.status >= 400) add(2, `dead:${p.path}`, `A dead link: "${from?.text || p.path}" leads to a page that says ${p.status}`, from?.from || p.path, from ? `On ${from.from}, click "${from.text}"` : `Open ${p.path}`, p.png);
    if (p.ms > SLOW_MS) add(3, `slow:${p.path}`, `A slow page: it took ${(p.ms / 1000).toFixed(1)} s to load`, p.path, `Open ${p.path}`);
    for (const s of p.signals || []) {
      if (s.type === 'script error') add(3, `js:${s.text}`, `A script error on the page: ${s.text}`, p.path, `Open ${p.path} with the browser's console open`);
      if (s.type === 'request failed') add(3, `req:${s.text}`, `Something the page needs failed to load: ${s.text}`, p.path, `Open ${p.path}`);
      if (s.type === 'error answer' && !s.text.endsWith(' ' + new URL(p.url).pathname)) add(3, `sub:${s.text}`, `Something the page asked for got an error: ${s.text}`, p.path, `Open ${p.path}`);
    }
    if (p.facts?.unlabelled?.length) add(3, `label:${p.path}`, `${p.facts.unlabelled.length} box${p.facts.unlabelled.length > 1 ? 'es have' : ' has'} no label${p.facts.unlabelled[0].placeholder ? ` (one only says "${p.facts.unlabelled[0].placeholder}" inside)` : ''}`, p.path, `Open ${p.path} and look for the box with no name next to it`);
    if (p.facts?.nameless) add(3, `nameless:${p.path}`, `${p.facts.nameless} button${p.facts.nameless > 1 ? 's or links have' : ' or link has'} no name a screen reader could say`, p.path, `Open ${p.path}`);
  }
  for (const ph of ex.phone) {
    const f = ph.facts;
    if (f.sideways) add(2, `phone-sideways:${ph.path}`, `At phone size (390 px) the page scrolls sideways: it is ${f.scrollWidth} px wide`, ph.path, `Open ${ph.path} on a phone, or narrow the window to 390 px`, ph.png);
    if (f.cutOff.length) add(2, `phone-cut:${ph.path}`, `At phone size, things are cut off at the edge: ${f.cutOff.slice(0, 3).map(t => `"${t}"`).join(', ')}`, ph.path, `Open ${ph.path} at 390 px wide`, ph.png);
    if (f.tiny.length) add(3, `phone-tiny:${ph.path}`, `At phone size, ${f.tiny.length} link${f.tiny.length > 1 ? "s or buttons are" : " or button is"} smaller than a fingertip (under 24 px): ${f.tiny.slice(0, 3).map(t => `"${t}"`).join(', ')}`, ph.path, `Open ${ph.path} at 390 px wide`, ph.png);
  }
  const byKey = new Map(); for (const f of out) if (!byKey.has(f.key)) byKey.set(f.key, f);
  // the same problem on several pages is one problem: one line, with every page it was on
  const byWhat = new Map();
  for (const f of byKey.values()) { const g = byWhat.get(f.what); if (!g) byWhat.set(f.what, { ...f, pages: [f.where] }); else if (!g.pages.includes(f.where)) g.pages.push(f.where); }
  return [...byWhat.values()].map(g => g.pages.length > 1 ? { ...g, where: g.pages.length > 3 ? `${g.pages.slice(0, 3).join(', ')} and ${g.pages.length - 3} more pages` : g.pages.join(', '), repeat: `${g.repeat} (the same on ${g.pages.length} pages)` } : g).sort((a, b) => a.severity - b.severity);
}
module.exports = { explore, findings, sameSite, isForm };
