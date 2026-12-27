// Doris the tester, part 1: explore a site from one link and collect facts, not opinions.
// She stays on the one site she was given (same address), opens one page at a time at a human pace, and never
// presses buttons while exploring (a button could delete or buy something). Pressing happens only in the form
// tries (tester-core.js), on invented details.
'use strict';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
const SLOW_MS = Number(process.env.DORIS_SLOW_MS || 3000);
const PACE = Number(process.env.DORIS_PACE_MS || 800);   // a human pace between pages (shorter only in tests with a pretend site)
const SKIP = /log ?out|sign ?out|delete|remove|cancel|unsubscribe|pay|checkout\/pay|admin|account\/close/i;

// a form worth trying: one form's own boxes and send button, no card boxes, no password (see tester-form.js)
const { isForm } = require('./tester-form');
// links to files, not pages: opening them starts a download, which is not a broken page
const FILE = /\.(pdf|zip|gz|rar|7z|docx?|xlsx?|pptx?|odt|ods|csv|txt|rtf|ics|vcf|jpe?g|png|gif|svg|webp|avif|mp3|wav|m4a|mp4|mov|avi|webm|dmg|exe|msi|apk|epub)$/i;
const SLOW_STOP_MS = Number(process.env.DORIS_SLOW_STOP_MS || 15000);   // two pages this slow and she stops looking round
function sameSite(href, origin) { try { const u = new URL(href); return u.origin === origin && /^https?:$/.test(u.protocol); } catch { return false; } }
const tidy = href => { const u = new URL(href); u.hash = ''; return u.href; };

// until: a time (ms) after which she stops looking round and says so
// For a morning visit: also (pages she knows and wants to see again, opened first), phoneAlso (paths to look at at
// phone size as well as the first few), and road: false (she presses nothing at all while looking round).
async function explore({ hands, start, profile, site, scope = '', maxPages = 8, phonePages = 3, log = () => {}, record = false, until = Infinity, also = [], phoneAlso = [], road = true }) {
  const origin = new URL(start).origin;
  const queue = [...new Set([tidy(start), ...also.filter(u => sameSite(u, origin)).map(tidy)])], seen = new Set(queue), pages = [], linksFrom = new Map(); let slowPages = 0, stopped = null;
  while (queue.length && pages.length < maxPages) {
    if (Date.now() > until) { stopped = 'time'; break; }
    if (slowPages >= 2) { stopped = 'slow'; break; }
    const url = queue.shift();
    try {
    const o = await hands('/open', { url, profile, record, site, scope }).catch(e => ({ ok: false, error: e.message, mine: true }));
    if (!o.ok) {
      const why = String(o.error || '');
      if (/download is starting/i.test(why)) continue;                    // a file, not a page
      if (/ERR_INVALID_AUTH_CREDENTIALS/i.test(why)) { pages.push({ url, path: new URL(url).pathname, status: 401, login: true }); continue; }   // it asked for a password: a members-only page, not broken
      // the site's doing (it timed out, refused, or the name didn't resolve) or hers (anything else)
      const siteFault = !o.mine && /timeout|net::|ERR_/i.test(why); if (/timeout/i.test(why)) slowPages++;
      pages.push({ url, path: new URL(url).pathname, error: why.slice(0, 160), mine: !siteFault }); continue;
    }
    if (o.ms > SLOW_STOP_MS) slowPages++;
    const s = await hands('/survey', {});
    if (!s.ok) throw new Error(s.error || 'the look round failed');
    const pic = await hands('/shot', { quality: 90, full: true, places: true }).catch(() => null);   // the page as she saw it
    const p = { url, path: new URL(url).pathname + new URL(url).search, status: o.status, ms: o.ms, title: o.look.title, signals: o.signals || [], facts: s.facts, form: isForm(o.look), jpeg: pic?.jpeg || null, places: pic?.places || null, size: pic?.size || null, login: o.look.elements.some(e => e.secret), png: o.png };
    // a bot check (e.g. "Just a moment…", a challenge page): she is turned away and does not try to get past it
    if ((p.status === 403 || p.status === 503 || p.status === 429) && (/just a moment|verify you are human|checking your browser|attention required/i.test((o.look.title || '') + ' ' + (o.look.text || '').slice(0, 400)) || p.signals.some(x => /challenge-platform|captcha/i.test(x.text)))) {
      p.botCheck = true; pages.push(p); log({ type: 'bot check', path: p.path, status: p.status });
      return { origin, pages, phone: [], linksFrom: {}, notVisited: queue.length, botCheck: { path: p.path, status: p.status } };
    }
    pages.push(p); log({ type: 'page', path: p.path, status: p.status, ms: p.ms });
    if (p.status < 400) for (const l of s.facts.links) {
      if (!sameSite(l.href, origin) || !new URL(l.href).pathname.startsWith(scope) || SKIP.test(l.href) || SKIP.test(l.text) || FILE.test(new URL(l.href).pathname)) continue;   // scope: stay inside the part of the site under test
      const h = tidy(l.href); if (!linksFrom.has(h)) linksFrom.set(h, { from: p.path, text: l.text, box: l.box });
      if (!seen.has(h)) { seen.add(h); queue.push(h); }
    }
    } catch (e) { pages.push({ url, path: new URL(url).pathname, error: String(e.message).slice(0, 160), mine: true }); }   // one bad page: noted, and she carries on
    await nap(PACE);   // a human pace
  }
  // No form found? Take the safe road to one, as a shopper would: one "Add to basket", then "Checkout"/"Continue"
  // links or buttons. Never anything that pays, buys, places an order, deletes or cancels.
  if (road && !pages.some(p => p.form && p.status < 400) && Date.now() < until && !stopped) {
    const found = await reachForm({ hands, pages, profile, site, scope, record, log }).catch(() => null);
    if (found) pages.push(found);
  }
  // phone size: the first few pages that opened
  const phone = [];
  const opened = pages.filter(p => p.status && p.status < 400);
  for (const p of [...new Set([...opened.filter(p => phoneAlso.includes(p.path)).slice(0, 5), ...opened.slice(0, phonePages)])].slice(0, Math.max(phonePages, Math.min(6, phoneAlso.length)))) {
    if (Date.now() > until) { stopped = stopped || 'time'; break; }
    try {
      const o = await hands('/open', { url: p.url, profile, record, site, scope }); if (!o.ok) continue;
      const s = await hands('/survey', { phone: true }); if (!s.ok) continue;
      phone.push({ path: p.path, facts: s.facts, png: s.png, jpeg: s.jpeg, size: { w: s.facts.scrollWidth, vw: s.facts.width } }); log({ type: 'phone', path: p.path, sideways: s.facts.sideways });
    } catch {}
    await nap(PACE);
  }
  return { origin, pages, phone, linksFrom: Object.fromEntries(linksFrom), notVisited: queue.length, stopped };
}

const ADD = /^\s*(add to (basket|cart|bag)|add)\s*$/i, NEXT = /checkout|check out|continue|proceed|next|delivery|your details/i, NEVER = /pay|buy now|\border\b|purchase|delete|remove|cancel|unsubscribe|log ?out|sign ?out/i;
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
const findings = ex => merge(facts(ex));
// what sticks out of a page that slides sideways, in words its owner can search for ('' when her browser couldn't tell)
const sticksOut = w => !w || w.kind === 'page' ? '' : w.name ? `. What sticks out: the ${w.kind} "${w.name}"` : w.starts ? `. What sticks out: the ${w.kind} that starts "${w.starts}"` : `. What sticks out: a ${w.kind}`;
// one entry for each problem on each page (a morning visit compares these with yesterday's)
function facts(ex) {
  if (ex.botCheck) return [];   // turned away at the door: nothing about the site itself was seen
  // page: the page she has to open again to check it (phone: at phone size), for an honest recheck
  let cur = null, curPhone = false;
  const out = [], add = (severity, key, what, where, repeat, png) => out.push({ severity, key, what, where, repeat, picture: png ? 'data:image/png;base64,' + png : null, seen: 1, tries: 1, page: cur, phone: curPhone });
  for (const p of ex.pages) {
    const from = ex.linksFrom[p.url]; cur = p.path; curPhone = false;
    if (p.mine) continue;                                                  // her own fault, not the site's: said separately
    if (p.status === 401 || p.status === 403) continue;                    // a page for members only is not broken
    if (p.error) add(2, `open:${p.path}`, `The page would not open: ${p.error}`, p.path, `Open ${p.path}`);
    else if (p.status >= 500) add(1, `5xx:${p.path}`, `The server failed (${p.status}) on this page`, p.path, `Open ${p.path}`);
    else if (p.status >= 400) add(2, `dead:${p.path}`, `A dead link: "${from?.text || p.path}" leads to a page that says ${p.status}`, from?.from || p.path, from ? `On ${from.from}, click "${from.text}"` : `Open ${p.path}`, p.png);
    if (p.ms > SLOW_MS) add(3, `slow:${p.path}`, `A slow page: it took ${(p.ms / 1000).toFixed(1)} s to load`, p.path, `Open ${p.path}`);
    for (const s of p.signals || []) {
      if (s.type === 'script error') add(3, `js:${s.text}`, `A script error on the page: ${s.text}`, p.path, `Open ${p.path} with the browser's console open`);
      if (s.type === 'request failed') add(3, `req:${s.text}`, `Something the page needs failed to load: ${s.text}`, p.path, `Open ${p.path}`);
      if (s.type === 'error answer' && !s.text.endsWith(' ' + new URL(p.url).pathname) && s.status !== 401 && s.status !== 403 && !/ \/favicon\.ico$/.test(s.text)) add(3, `sub:${s.text}`, `Something the page asked for got an error: ${s.text}`, p.path, `Open ${p.path}`);
    }
    if (p.facts?.unlabelled?.length) add(3, `label:${p.path}`, `${p.facts.unlabelled.length} box${p.facts.unlabelled.length > 1 ? 'es have' : ' has'} no label${p.facts.unlabelled[0].placeholder ? ` (one only says "${p.facts.unlabelled[0].placeholder}" inside)` : ''}`, p.path, `Open ${p.path} and look for the box with no name next to it`);
    if (p.facts?.nameless) add(3, `nameless:${p.path}`, `${p.facts.nameless} button${p.facts.nameless > 1 ? 's or links have' : ' or link has'} no name a screen reader could say`, p.path, `Open ${p.path}`);
  }
  for (const ph of ex.phone) {
    const f = ph.facts; cur = ph.path; curPhone = true;
    if (f.sideways) add(2, `phone-sideways:${ph.path}`, `At phone size (390 px) the page scrolls sideways: it is ${f.scrollWidth} px wide${sticksOut(f.wide)}`, ph.path, `Open ${ph.path} on a phone, or narrow the window to 390 px`, ph.png);
    if (f.cutOff.length) add(2, `phone-cut:${ph.path}`, `At phone size, things are cut off at the edge: ${f.cutOff.slice(0, 3).map(t => `"${t}"`).join(', ')}`, ph.path, `Open ${ph.path} at 390 px wide`, ph.png);
    const tn = f.tinyCount ?? f.tiny.length;   // every one, not just the first few named
    if (tn) add(3, `phone-tiny:${ph.path}`, `At phone size, ${tn} link${tn > 1 ? "s or buttons are" : " or button is"} smaller than a fingertip (under 24 px): ${f.tiny.slice(0, 3).map(t => `"${t}"`).join(', ')}`, ph.path, `Open ${ph.path} at 390 px wide`, ph.png);
  }
  const byKey = new Map(); for (const f of out) if (!byKey.has(f.key)) byKey.set(f.key, f);
  return [...byKey.values()];
}
function merge(list) {
  // the same problem on several pages is one problem: one line, with every page it was on
  const byWhat = new Map();
  for (const f of list) { const g = byWhat.get(f.what); if (!g) byWhat.set(f.what, { ...f, pages: [f.where], opened: [f.page] }); else if (!g.pages.includes(f.where)) { g.pages.push(f.where); g.opened.push(f.page); } }
  return [...byWhat.values()].map(g => g.pages.length > 1 ? { ...g, where: g.pages.length > 3 ? `${g.pages.slice(0, 3).join(', ')} and ${g.pages.length - 3} more pages` : g.pages.join(', '), repeat: `${g.repeat} (the same on ${g.pages.length} pages)` } : g).sort((a, b) => a.severity - b.severity);
}
module.exports = { explore, findings, facts, sticksOut, merge, sameSite, isForm, FILE };
