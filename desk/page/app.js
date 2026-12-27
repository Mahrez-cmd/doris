// The page's own workings: asks the server how things stand, decides which screen that is, and does what is pressed.
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app'), calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width:900px)');
let after = 0, first = true, state = null, testId, expecting = null, lastSignal = '', shown = '', failed = 0;

// ---------- what the server says, turned into what the page needs ----------
const SCREEN_NOTES = new Set(['proof', 'proven', 'no address', 'own link', 'limit all', 'limit mine', 'not started', 'fault', 'turned away', 'queue full', 'report']);
const BASE_TRIES = ['normal', 'empty', 'email', 'long', 'accents', 'twice'];
function read(s) {
  state = s;
  for (const m of s.messages) { M.messages.push(m); after = Math.max(after, m.n); addToLog(m); }
  if (M.messages.length > 400) M.messages.splice(0, M.messages.length - 400);
  const ms = M.messages, lim = s.limits || {}, used = s.tests || {};
  M.voice = !!s.voice; M.sample = s.sampleSite || null; M.care = s.care || null; M.offer = s.careOffer || null; M.house = s.house || null;
  M.waits = s.queue > 0 ? waitsFor(ms) : null; M.knockOn = !!(s.knock || s.care?.knock)?.on;
  M.ask = s.ask || { of: lim.testsPerDay, ofMine: lim.testsPerVisitor, left: Math.max(0, (lim.testsPerDay || 0) - (used.all || 0)), mine: Math.max(0, (lim.testsPerVisitor || 0) - (used.mine || 0)) };
  // the link they gave last: "It's there" sends it again
  M.link = null; for (let i = ms.length - 1; i >= 0 && !M.link; i--) if (ms[i].from === 'you') M.link = Words.linkIn(ms[i].text);

  // the last thing that happened which has a screen of its own
  M.event = M.eventN = null; M.proof = null; M.miss = false; M.reason = ''; let done = false;
  for (let i = ms.length - 1; i >= 0; i--) {
    const m = ms[i], n = Words.noteOf(m);
    if (Words.ended(m)) { done = true; break; }
    if (!n || !SCREEN_NOTES.has(n)) continue;
    if (n === 'report') { done = true; break; }
    M.event = n; M.eventN = m.n; M.eventAt = m.at; M.reason = Words.reasonOf(m);
    if (n === 'proof') {
      M.proof = { ...m.proof, reason: Words.reasonOf(m), moved: Words.movedTo(m) };
      for (let j = i - 1; j >= 0; j--) { const o = Words.noteOf(ms[j]); if (o === 'proof') { M.miss = ms[j].proof?.code === m.proof?.code; break; } if (o && SCREEN_NOTES.has(o) || Words.ended(ms[j])) break; }
    }
    break;
  }
  const past = M.eventAt && new Date(M.eventAt).toISOString().slice(0, 10) !== new Date(Api.now()).toISOString().slice(0, 10);
  if (/^limit/.test(M.event || '') && past) M.event = null;   // yesterday's limit is over
  M.done = done;

  // a test that is waiting or running for this visitor
  // (her list is out about half a minute before the desk is free again, because the PDF is made last)
  const lastAt = f => { for (let i = ms.length - 1; i >= 0; i--) if (f(ms[i])) return i; return -1; };
  const start = lastAt(Words.began), end = lastAt(m => Words.ended(m) || Words.noteOf(m) === 'fault'), begun = start > end;
  const running = s.busy === 'you' && (Math.max(start, lastAt(m => Words.noteOf(m) === 'proven')) > end || (s.job?.started && Date.parse(s.job.started) > Date.parse(ms[end]?.at || 0)));
  M.active = null;
  if (M.waits === 'test') M.active = { place: s.queue, kind: 'test', host: s.job?.host || M.proof?.host || hostOf(M.link) };
  else if (s.busy === 'you') {
    const kind = s.job?.kind || (begun ? Words.began(ms[start]) : running ? 'test' : 'visit');
    if (kind === 'test' || kind === 'recheck') M.active = !running ? null : { kind, host: s.job?.host || (begun ? Words.hostIn(ms[start]) : hostOf(M.link)), started: s.job?.started || (begun && ms[start].at) || new Date(Api.now()).toISOString(), doing: s.job?.doing || null };
  }
  M.tries = []; M.doing = { what: 'look' };
  if (M.active && !M.active.place) {
    const since = ms.slice(begun ? start + 1 : ms.length).filter(m => m.from === 'knot' && m.knot), last = since.at(-1);
    M.tries = since.filter(m => m.knot.e === 'try').map(m => ({ try: m.knot.try, again: m.knot.again, bad: m.knot.bad, at: m.at }));
    M.doing = M.active.doing || (!last || last.knot.e === 'found' ? { what: 'look' } : last.knot.e === 'save' ? { what: 'try', try: 'normal' } : last.knot.e === 'rewind' ? { what: 'try', ...named(last.knot.before) } : { what: 'rewind', ...nextTry() });
    M.doingAt = last?.at || M.active.started;
    if (M.doing.what === 'rewind' && !M.doing.try && !M.active.doing) M.doing = { what: 'write' };
  }
  // what she said last about a list, and the note from her memory that came with a second check
  const lately = ms.slice(Math.max(0, start)); M.said = lately.find(m => m.from === 'doris' && m.speak && /^\d+ (problem|fixed)/.test(m.text)) || null;
  M.memory = lately.find(m => m.from === 'memory' && (m.memory || /last test/.test(m.text))) || null;
  const w = lastAt(Words.ended); M.words = w < 0 ? null : ms[w].text; M.wordsN = w < 0 ? null : ms[w].n; const r = lastAt(m => Words.noteOf(m) === 'report'); M.reportN = r < 0 ? null : ms[r].n;
}
// What is waiting in the queue: a test takes over the screen, a morning visit or a shopping trip doesn't.
// The note that gave them their place stands right after what they asked for. What they've said since (a question, another press) changes nothing.
function waitsFor(ms) {
  const told = (from, none) => { for (let i = from; i >= 0; i--) if (Words.noteOf(ms[i]) === 'queued') return i; return none; };
  for (let i = told(ms.length - 1, ms.length) - 1; i >= 0; i--) {
    const m = ms[i], n = Words.noteOf(m);
    if (n === 'restarted') { if (/in the middle of your test/.test(m.text)) return 'test'; i = told(i, i); continue; }   // "You've kept your place": the place they were given before
    if (['doris', 'knot', 'memory', 'standin'].includes(m.from) || ['queued', 'report'].includes(n)) continue;
    if (n === 'proven' || (m.from === 'desk' && /^Before she starts: /.test(m.text))) return 'test'; if (m.from !== 'you') return 'other';
    return /please test the Jolly Jumpers|\b(fixed|check again|recheck|test again|try again|go again)\b/i.test(m.text) ? 'test' : 'other';
  }
  return 'other';
}
const hostOf = link => { try { const u = new URL(link); return u.host + u.pathname.replace(/\/$/, ''); } catch { return ''; } };
const named = t => { const [x, again] = String(t || '').split(' '); return { try: x || null, again: again === 'again' }; };
// without a word from the server, the next try is the next in her usual order, then each one that went wrong once more
function nextTry() {
  const did = M.tries.filter(t => !t.again).map(t => t.try), order = M.active.kind === 'recheck' ? [] : BASE_TRIES, n = order.find(t => !did.includes(t)); if (n) return { try: n, again: false };
  const bad = M.tries.filter(t => t.bad && !t.again).map(t => t.try), twice = M.tries.filter(t => t.again).map(t => t.try), r = bad.find(t => !twice.includes(t)); return r ? { try: r, again: true } : {};
}

// ---------- which screen ----------
function home() {
  if (M.active) return M.active.place ? 'queue' : M.active.kind === 'recheck' ? 'checking' : 'testing';
  const old = M.eventAt && age(M.eventAt) > 12 * 3600 && (M.care || hasList());   // something left half done long ago gives way to her letters and lists
  if (!old) { if (M.event === 'proof') return 'code'; if (/^limit/.test(M.event || '')) return 'limit'; if (M.event === 'fault') return 'fault'; if (M.event === 'not started') return 'stopped'; if (M.event === 'turned away') return 'away'; }
  const care = M.care, news = care && Math.max(...[care.since, care.days?.[0]?.at, care.letter?.at].map(t => Date.parse(t) || 0));
  if (care && (!M.test || news > Date.parse(M.test.at) || care.stopped)) return 'mornings';
  return hasList() ? listScreen() : 'start';
}
const hasList = () => !!(M.test || M.words || M.fetching);
const listScreen = () => M.fetching && !M.test ? 'fetching' : !M.test ? (/^The site's bot check/.test(M.words || '') ? 'away' : 'words') : M.test.turnedAway ? 'away' : M.test.kind === 'recheck' && M.test.verdicts ? 'after' : 'list';
function place() {
  const h = location.hash.slice(1);
  if (['start', 'watch', 'example'].includes(h)) return h;
  if (h === 'list' && hasList()) return listScreen();
  if ((h === 'mornings' || h === 'letter') && M.care) return 'mornings';
  return home();
}
const go = h => { if (location.hash.slice(1) === h) return render(); history.pushState(null, '', h ? '#' + h : location.pathname); render(true); };

// Drawn again only when something in it has changed, so nobody loses their place, their typing or their focus.
const parts = { start: () => [S.err, S.looking, M.ask, !!M.house, M.house?.days, M.care?.unread, !!M.care, M.care?.on, M.test?.id, M.active?.place, !!M.active, !!M.sample], code: () => [M.proof, M.miss, S.way, S.looking, S.putOn], queue: () => [], testing: () => [M.active?.started], checking: () => [M.active?.started],
  list: () => [M.test, S.mended, M.offer, M.ask, M.care?.on, M.care?.next, M.voice, M.said?.n], after: () => [M.test, S.mended, M.offer, M.ask, M.care?.on, M.care?.next, M.voice, M.said?.n, M.memory?.n], words: () => [M.words, M.offer, M.ask], mornings: () => [{ ...M.care, unread: 0, knock: 0 }, M.knock, S.forget, M.ask, M.test?.id],
  watch: () => { const h = M.house, d = h?.demo; return d && !d.done ? [d.id, 'going'] : [h, M.knock]; }, limit: () => [M.event, !!M.test, M.ask], fault: () => [S.looking, M.link], stopped: () => [S.looking, M.reason], example: () => [M.ask], away: () => [], fetching: () => [] };
function render(moved = false) {
  if (first) return;
  const at = place(), key = at + JSON.stringify(parts[at]?.() || []), was = shown.split('\u0000')[0];
  if (shown !== at + '\u0000' + key) {
    const f = document.activeElement, keep = f && app.contains(f) && was === at ? (f.id ? '#' + f.id : f.dataset.do ? `[data-do="${f.dataset.do}"]${f.dataset.n ? `[data-n="${f.dataset.n}"]` : ''}${f.dataset.way ? `[data-way="${f.dataset.way}"]` : ''}` : null) : null, sel = keep === '#text' ? [f.selectionStart, f.selectionEnd] : null, opened = $$('details[data-keep][open]', app).map(d => d.dataset.keep);
    app.innerHTML = V[at](); shown = at + '\u0000' + key; document.documentElement.dataset.at = at;
    for (const k of opened) { const d = $(`details[data-keep="${CSS.escape(k)}"]`, app); if (d) d.open = true; }
    if (was !== at) { app.firstElementChild?.classList.add('arrive'); scrollTo(0, 0); document.title = title(at); if (was) $('#live').textContent = $('h1', app)?.textContent || ''; if (moved) $('h1', app)?.focus({ preventScroll: true }); }
    else if (keep) { const k = $(keep, app); k?.focus({ preventScroll: true }); if (sel && k) k.setSelectionRange(...sel); }
    drawn(at);
  }
  if (at === 'mornings') { if (location.hash === '#letter' && was !== at) $('#letter')?.scrollIntoView(); seen(); }
  $('#counter').hidden = at !== 'start'; if (at === 'queue') $('#place').textContent = M.active.place; tick();
}
const title = at => { const t = M.test, n = t?.problems?.length; return `${at === 'list' ? (n ? many(n, 'bug') : 'Nothing she could fault') : at === 'after' ? $('h1', app).textContent.trim().replace(/\.$/, '') : at === 'mornings' && M.care?.unread ? 'A letter from Doris' : TITLE[at] || 'Doris'}${/Doris/.test(TITLE[at] || '') || at === 'mornings' && M.care?.unread ? '' : ' · Doris'}`; };
function drawn(at) {
  phones(); hush();
  $$('canvas[data-week]', app).forEach(c => Wool.strip(c, weekOf(...(c.dataset.week === 'care' ? [M.care.days, M.care.stopped ? null : M.care.next] : [M.house.days, M.house.next])), 100));
  if ($('#demo')) Wool.strip($('#demo'), ['empty', 'email', 'long', 'accents', 'twice'].map((icon, i) => ({ icon, tone: i < 4 ? 'bad' : 'fine' })));
}
// the pictures taken at phone size: a frame shows where the phone's screen ends and what spills over it
function phones() { $$('.pic.ph .scr', app).forEach(s => { const i = $('img', s), page = +i.dataset.wide, screen = +i.dataset.screen, room = s.parentNode.clientWidth - 28 || 300, k = Math.min(1, Math.min(room, 460) / Math.max(page, screen)); s.style.setProperty('--iw', page * k + 'px'); s.style.setProperty('--edge', screen * k + 'px'); s.style.width = page <= screen ? screen * k + 'px' : ''; }); }
addEventListener('resize', () => phones());

// ---------- while she works: the scarf, the clock and what she's doing ----------
const age = iso => Math.max(0, (Api.now() - Date.parse(iso)) / 1000), nearly = (t, usual) => .94 * (1 - Math.exp(-1.6 * t / usual));   // gets close, never says done before it is
let ticking = null;
function tick() {
  const at = place(), test = at === 'testing' || at === 'checking', visit = at === 'watch' && M.house?.demo && !M.house.demo.done;
  if (test) testTick(); if (visit) visitTick();
  if ((test || visit) && !document.hidden) ticking ||= setInterval(tick, calm.matches ? 1000 : 100); else if (ticking) { clearInterval(ticking); ticking = null; }
}
const setText = (el, t) => { if (el && el.textContent !== t) el.innerHTML = esc(t).replace('not-an-email', '<span class="nb">$&</span>'); };
function testTick() {
  const d = M.doing, phase = d.what === 'look' ? 0 : d.what === 'write' ? 2 : 1, t = age(M.active.started);
  setText($('#now'), phase === 0 ? 'She’s having a look round.' : phase === 2 ? 'She’s writing your list.' : NOW[d.try] || 'She’s trying your form.');
  setText($('#try'), phase === 0 ? 'Every page she can reach, up to 8, on a computer and at phone size.' : phase === 2 ? 'Worst first, with a picture for each one.' : d.what === 'rewind' ? 'First her computer goes back to where it was, so every try starts the same.' : d.again ? 'Once more, to be sure.' : 'Trying it now.');
  $$('.steps3 li').forEach((l, i) => { l.className = i < phase ? 'ok' : i === phase ? 'on' : ''; if (i === phase) l.setAttribute('aria-current', 'step'); else l.removeAttribute('aria-current'); });
  setText($('#bad'), String(M.tries.filter(x => x.bad).length)); setText($('#ok'), String(M.tries.filter(x => !x.bad).length)); setText($('#clock'), mmss(t));
  const squares = [{ icon: 'look', tone: phase === 0 ? 'open' : 'fine' }, ...M.tries.map(x => ({ icon: x.try, tone: x.bad ? 'bad' : 'fine' }))], going = phase === 1 ? [{ icon: d.try, tone: 'open' }] : phase === 2 ? [{ icon: 'letter', tone: 'open' }] : [];
  knitting([...squares, ...going], phase === 0 ? nearly(t, 25) : squares.length + nearly(age(M.doingAt), phase === 2 ? 20 : 14), t);
}
function visitTick() {
  const d = M.house.demo, i = Math.max(0, STAGES.indexOf(d.stage)), steps = d.steps || [];
  setText($('#now'), ({ waiting: 'She’s finishing something else first.', breaking: 'We’re breaking something.', round: 'She’s going round now.', twice: 'Something’s new. She’s looking again.', writing: 'She’s writing her letter.' })[d.stage] || 'She’s going round now.');
  const log = $('#log-steps'); if (log && log.childElementCount !== steps.length) log.innerHTML = steps.map(s => `<li><time datetime="${esc(s.at)}">${mmss(Math.max(0, (Date.parse(s.at) - Date.parse(d.at)) / 1000))}</time><span>${nice(tidy(s.text))}</span></li>`).join('') || '<li><time>0:00</time><span>Getting her coat on.</span></li>';
  const all = [['breaking', 'moth', 'bad'], ['round', 'look', 'fine'], ['twice', 'moth', 'bad'], ['writing', 'letter', 'fine']].filter(([s]) => STAGES.indexOf(s) <= i && (s !== 'twice' || d.stage === 'twice' || steps.some(x => /again, to be sure/.test(x.text))));
  knitting(all.map(([s, icon, tone]) => ({ icon, tone: s === d.stage ? 'open' : tone })), Math.max(0, all.length - 1) + nearly(age(steps.at(-1)?.at || d.at), d.stage === 'round' ? 25 : 8), age(d.at));
}
function knitting(squares, done, t) {
  const c = $('#scarf'); if (!c) return; const still = calm.matches; if (still) done = Math.floor(done) + (done % 1 ? .5 : 0);   // less movement asked for: the square she's on stays half knitted until it's done
  // where she stands beside it, the scarf ends at her sleeve and grows away from her; where she's below it, it grows across the screen
  const box = c.getBoundingClientRect(), her = $('.knitter img')?.getBoundingClientRect(), at = her?.width && her.top < box.top && her.bottom > box.bottom ? her.left - box.left + her.width * .2 : null;
  const k = JSON.stringify(squares) + [done, c.clientWidth, at]; if (still && c.shows === k) return; c.shows = k; Wool.draw(c, squares, done, { t: still ? 0 : t, at });   // kept on the canvas itself: a screen drawn again gets a new one
}

// ---------- the conversation ----------
const FACE = { stuck: 'stuck', done: 'happy' };
function addToLog(m) {
  if (m.letter && !m.speak) return;   // the rest of a letter is on the page itself, with its pictures
  const d = document.createElement('div'); d.className = 'msg m-' + m.from;
  if (m.from === 'knot') { const k = m.knot || {}; if (k.e === 'try') d.classList.add(k.bad ? 'bad' : 'ok'); if (k.e === 'rewind') d.classList.add('back'); d.textContent = m.text; }
  else d.innerHTML = (m.from === 'desk' ? '' : `<span class="from">${{ doris: 'Doris', you: 'You', memory: 'Her memory' }[m.from] || 'Stand-in (not AI, not Doris)'}</span>`) + (m.own && m.text.includes('\n') ? `<span class="aside">${esc(m.text.split('\n')[0])}</span>${esc(m.text.slice(m.text.indexOf('\n') + 1))}` : esc(m.text)).replace(/\n/g, '<br>')   // an answer from her own notes: first, quietly, that she can't chat
    + (m.shot ? `<button type="button" class="shot" data-do="zoom" data-src="${esc(Api.shot(m.shot))}" data-alt="What she saw when this happened"><img src="${esc(Api.shot(m.shot))}" alt="What she saw when this happened" loading="lazy"></button>` : '')
    + (m.evidence?.length ? `<div class="evidence">Her last steps: ${m.evidence.map(e => `#${e.n} ${esc(e.what)}: ${esc(e.result)}${e.shot ? ` (<a href="${esc(Api.shot(e.shot))}" target="_blank" rel="noopener">picture</a>)` : ''}`).join('; ')}</div>` : '')
    + (m.letter ? `<br><a class="lnk" href="${m.demo ? '#watch' : '#letter'}" data-do="letter">Read her letter</a>` : '')
    + (m.from === 'doris' && m.speak ? `<button type="button" class="hear play" data-do="hear" data-n="${m.n}" aria-pressed="false" ${M.voice ? '' : 'hidden'}>Hear her say it</button>` : '');
  const log = $('#log'), end = log.scrollHeight - log.scrollTop - log.clientHeight < 90; log.append(d); if (end) log.scrollTop = log.scrollHeight;
  if (first) return;
  if (m.from === 'doris' && m.speak && S.sound && M.voice) line(m.n);
  // the desk said something that has no screen of its own: say it out loud, unless the conversation is open
  const n = Words.noteOf(m); if (m.from === 'desk' && !$('#asker').open && !m.demo && !/^(Before she starts|On these visits)/.test(m.text) && (!n || n === 'restarted' || n === 'no test' || (n === 'queued' && M.waits !== 'test') || (n === 'queue full' && place() !== 'start')) && !/report|Box/.test(m.text)) word(m.text);
}
function counter(s) {
  $('#brain').textContent = s.brain || ''; $('#shoplink').href = s.shopUrl || '#';
  $('#busy').textContent = s.busy === 'you' ? (s.phase === 'rewinding' ? 'Her computer is going back to her last save.' : 'She’s busy with something for you.') : s.busy ? (s.queue ? `She’s busy. You’re number ${s.queue} in the queue.` : 'She’s busy with someone else.') : 'She’s free.';
  $('#limits').textContent = `Shopping visits: ${s.limits.stepsPerVisit} steps each, ${s.limits.visitsPerDay} a day for everyone, ${s.today} so far today.${s.box ? ' Finished visits are kept in Box.' : ''}`;
  const sw = Object.entries(s.fixes || {}).map(([k, on]) => `<div class="switch"><button type="button" class="btn sm ${on ? 'two' : ''}" data-do="shopfix" data-fix="${esc(k)}" data-on="${on ? 0 : 1}" aria-pressed="${!!on}">${on ? 'Mended' : 'Broken'}</button><span>${esc(s.fixNames[k])}</span></div>`).join(''); if ($('#switches').dataset.is !== sw) { const f = document.activeElement?.dataset?.fix; $('#switches').innerHTML = sw; $('#switches').dataset.is = sw; if (f) $(`[data-fix="${f}"]`)?.focus(); }
  const k = s.knit, box = $('#knit'), sig = JSON.stringify([k, s.phase]); if (box.dataset.is !== sig) { box.dataset.is = sig; box.parentNode.hidden = !k; if (k) { box.setAttribute('aria-label', `Her saves so far: ${k.squares.length}`); knitShop(); } }
  const steps = (s.visit?.steps || []).map(x => `<li>${esc(x.what)}: ${esc(x.result)}${x.shot ? ` <a href="${esc(Api.shot(x.shot))}" target="_blank" rel="noopener">picture</a>` : ''}</li>`).join(''); if ($('#steps').dataset.is !== steps) { $('#steps').innerHTML = steps; $('#steps').dataset.is = steps; } $('#steps').closest('details').hidden = !steps;
  $('#go').disabled = $('#testdemo').disabled = s.busy === 'you'; $('#again').disabled = s.busy === 'you' || (s.visit?.outcome !== 'stuck' && !s.siteTest); $('#why').disabled = s.busy === 'you' || (!s.visit && !s.siteTest);
  $$('.play').forEach(b => { b.hidden = !M.voice; }); const so = $('#sound'); if (so) so.hidden = !M.voice; if (!M.voice && saying != null) hush();
}
function knitShop() { const k = state?.knit, c = $('#knit'); if (!k || !c.clientWidth) return; Wool.draw(c, k.squares.map((q, i) => ({ icon: q.icon, tone: k.stuckSquare === i ? 'bad' : 'fine' })), k.squares.length, { needles: false }); }
$('#behind').addEventListener('toggle', knitShop);

// ---------- her voice ----------
const audio = new Audio(), lines = []; let saying = null;
const mark = () => $$('[data-do=hear]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === saying)));
function line(n) { lines.push(n); if (saying == null) nextLine(); }
function nextLine() { saying = lines.shift() ?? null; mark(); if (saying == null) return; audio.src = Api.voice(saying); audio.play().catch(nextLine); }   // a line that can't be spoken is still there to read
function hush() { if (S.sound) return mark(); lines.length = 0; audio.pause(); saying = null; mark(); }
audio.onended = nextLine; audio.onerror = () => { if (saying != null) nextLine(); };

// ---------- small helpers ----------
let wordTimer = null;
function word(text) { $('#word p').textContent = text; $('#word').hidden = false; clearTimeout(wordTimer); wordTimer = setTimeout(() => { $('#word').hidden = true; }, 6000 + 60 * text.length); }
async function copy(text, b) {
  try { await navigator.clipboard.writeText(text); } catch { const a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; (b.closest('dialog') || document.body).append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} a.remove(); if (!ok) return word('Your browser wouldn’t let the page copy. Select the text and copy it yourself.'); }
  b.dataset.words ||= b.textContent; b.textContent = 'Copied'; $('#live').textContent = 'Copied'; clearTimeout(b.t); b.t = setTimeout(() => { b.textContent = b.dataset.words; }, 1800);
}
const groupOf = g => ({ list: M.test?.problems, example: EXAMPLE.test.problems, still: M.test?.verdicts?.filter(v => v.now === 'still there'), new: M.test?.verdicts?.filter(v => v.now === 'new') })[g] || [];
function toCopy(k) {
  const [what, a, b] = [k.split(':')[0], k.split(':')[1], k.split(':').slice(2).join(':')];
  if (what === 'code') return M.proof.code; if (what === 'tag') return `<meta name="doris-verify" content="${a || M.proof.code}">`; if (what === 'link') return M.care.link;
  if (what === 'bug') return bugText(groupOf(a)[+b], +b + 1); if (what === 'all') return groupOf(a).map((p, i) => bugText(p, i + 1)).join('\n\n');
  if (what === 'news') { const n = [M.care?.letter, ...(M.care?.letters || [])].find(l => l?.id === a)?.news[+b]; return n ? `${tidy(n.what)}\nWhere: ${placeName(n.where)}\nTo see it again: ${tidy(n.repeat)}.${n.since ? '\n' + n.since : ''}` : ''; }
  return '';
}
const openChat = () => { const d = $('#asker'); if (d.open) return; wide.matches ? d.show() : d.showModal(); $('#log').scrollTop = $('#log').scrollHeight; $('#word').hidden = true; $('#question').focus(); };
const closeChat = () => { $('#asker').close(); $('#talk')?.focus({ preventScroll: true }); };
let sawLetter = null;
function seen() { const l = M.care?.letter; if (!l || !M.care.unread || document.hidden || sawLetter === l.id) return; sawLetter = l.id; Api.seen().catch(() => { sawLetter = null; }); }

// ---------- asking the server ----------
let polling = false, timer = null, quick = 0;
const soon = (ms = 20000) => { quick = Date.now() + ms; clearTimeout(timer); poll(); };   // after a press, look more often for a while
const busyNow = () => !!(state && (state.busy === 'you' || state.queue || M.house?.demo && !M.house.demo.done || M.care?.now));
async function poll() {
  if (polling) return; polling = true; clearTimeout(timer);
  try {
    const s = await Api.state(after), wasFirst = first; read(s); failed = 0; $('#lost').hidden = true;
    if (first && !M.messages.length) $('#log').innerHTML = '<div class="msg m-doris"><span class="from">Doris</span>Hello, love. I’m Doris. Paste your website’s link and I’ll go over it like a stranger would. If something’s daft, I’ll tell you.</div>';
    const id = s.testId !== undefined ? s.testId : M.wordsN; if (!id && testId) M.test = null;
    if (id && id !== testId) { M.test = null; S.mended = null; S.open = {}; fetchTest(); } else if (M.test && !M.test.report && M.reportN && M.test.asked !== M.reportN) fetchTest();   // once more when the PDF is ready
    testId = id;
    if ((M.care?.on || M.house) && M.knock === undefined) askKnock();
    first = false; reply(); counter(s);
    // something began or ended: anyone who is where it happens goes along with it
    const signal = JSON.stringify([!!M.active, !!M.active?.place, M.active?.kind]); if (!wasFirst && signal !== lastSignal && !['#start', '#watch', '#example', ''].includes(location.hash)) history.replaceState(null, '', location.pathname); lastSignal = signal;
    render();
  } catch (e) { if (++failed > 2) { $('#lost').hidden = false; } if (e.message !== 'offline' && !/^\d+$/.test(e.message)) console.error(e); }
  polling = false;
  if (document.hidden && !busyNow()) return;   // nobody is looking and nothing is going on: ask again when the page is shown
  timer = setTimeout(poll, Date.now() < quick ? 500 : document.hidden ? 15000 : 1500);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { clearTimeout(timer); poll(); } });
async function fetchTest() {
  if (M.fetching) return; M.fetching = true; const asked = M.reportN;
  for (let i = 0; i < 3; i++) { try { const t = await Api.test(); if (!Array.isArray(t.problems)) throw new Error('404'); M.test = { ...t, asked }; break; } catch (e) { if (e.message === '404') break; await new Promise(ok => setTimeout(ok, 1500)); } }
  M.fetching = false; render();
}
async function askKnock() { M.knock = 'no'; try { await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/knock.js'; s.onload = ok; s.onerror = no; document.head.append(s); }); M.knock = await DorisKnock.can(); } catch {} render(); }

// Something was sent and the answer comes as a message. Until it does, the button that was pressed says so.
function expect() { expecting = { n: after, until: Date.now() + 25000 }; S.looking = true; S.err = ''; render(); soon(); }
const SAYS = { 'own link': 'That’s Doris’s own page. Paste the link to your website.', 'queue full': 'Her queue is full just now. Try again in a few minutes.' };
const REASONS = [[/does not exist/, 'There’s no website at that address. Check the spelling.'], [/private/, 'That address is private, so she can’t reach it. She only tests public websites.'], [/number address/, 'That’s a bare number address. She needs the website’s name, like yoursite.com.'], [/name and password/, 'That link has a name and password in it. Paste it without them.']];
function reply() {
  if (!expecting) return; const m = M.messages.find(x => x.n > expecting.n && x.from === 'desk'), n = m && Words.noteOf(m);
  if (!m && !M.active) { if (Date.now() < expecting.until) return; expecting = null; S.looking = false; $$('[aria-busy=true]', app).forEach(b => b.removeAttribute('aria-busy')); if (place() === 'start') S.err = 'Doris hasn’t answered. Try again in a moment.'; else word('Doris hasn’t answered. Try again in a moment.'); return; }
  expecting = null; S.looking = false; $$('[aria-busy=true]', app).forEach(b => b.removeAttribute('aria-busy'));
  if (n === 'no address' || SAYS[n]) { S.err = SAYS[n] || REASONS.find(([re]) => re.test(Words.reasonOf(m)))?.[1] || `She can’t test that address: ${Words.reasonOf(m)}.`; if (location.hash !== '#start') history.replaceState(null, '', '#start'); render(); $('#text')?.focus(); return; }
  S.draft = ''; if (location.hash) history.pushState(null, '', location.pathname);
}
const send = async (text, how = Api.say) => { expect(); try { await how(text); soon(); } catch (e) { expecting = null; S.looking = false; render(); word(e.message); } };
// a press that the server answers at once
async function press(b, what, done) { if (b.getAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true'); try { await what(); await done?.(); soon(4000); } catch (e) { if (e.said) soon(4000); else word(e.message); } b.removeAttribute('aria-busy'); }

const DO = {
  talk: () => $('#asker').open ? closeChat() : openChat(),
  close: b => b.closest('dialog').id === 'asker' ? closeChat() : b.closest('dialog').close(),
  hear: b => { const n = +b.dataset.n, was = saying === n; lines.length = 0; audio.pause(); saying = null; if (was) return mark(); line(n); },
  copy: b => copy(toCopy(b.dataset.copy), b),
  zoom: b => { const z = $('#zoom'), i = $('img', z); i.src = b.dataset.src; i.alt = b.dataset.alt; z.showModal(); },
  open: b => { const ol = b.closest('ol'), g = ol.dataset.group, n = +b.dataset.n, split = matchMedia('(min-width:980px)').matches && ol.parentNode.classList.contains('split'); S.open[g] = S.open[g] === n && !split ? -1 : n; $$('.bug', ol).forEach((x, i) => { const on = i === S.open[g]; x.setAttribute('aria-expanded', String(on)); $('#' + x.getAttribute('aria-controls')).hidden = !on; }); phones(); },
  sample: () => { S.draft = M.sample.url; S.putOn = false; send(M.sample.url); render(); },
  way: b => { S.way = b.dataset.way; render(); },
  there: () => send(M.link ? `The code is on my site: ${M.link}` : `The code is on my site: https://${M.proof.host}`),
  put: b => press(b, () => Api.sample(M.sample.owner, { verify: M.proof.code }), () => { S.putOn = true; DO.there(); }),
  mend: b => press(b, async () => { for (const fix of ['long', 'empty', 'email', 'prices']) await Api.sample(M.sample.owner, { fix, on: 1 }); }, () => { S.mended = 'Mended: long names, the empty form, the email check and the Prices link.'; render(); }),
  recheck: b => { if (b.getAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true'); send('I’ve fixed it, check again please!', Api.recheck); },
  letter: () => { if (!wide.matches) closeChat(); },
  take: b => press(b, Api.take, () => { go('mornings'); }),
  round: b => press(b, Api.round), full: b => press(b, Api.full, () => { go(''); }),
  stop: b => press(b, () => Api.stop(false)), 'ask-forget': () => { S.forget = true; render(); }, keep: () => { S.forget = false; render(); },
  forget: b => press(b, () => Api.stop(true), () => { S.forget = false; go('start'); word('Forgotten. Her diary and letters are gone.'); }),
  leave: b => press(b, () => Api.leave(b.dataset.key, b.dataset.on === '1')),
  knock: b => press(b, async () => { const r = await DorisKnock.on(); M.knock = await DorisKnock.can(); render(); if (r?.ok === false) throw new Error(r.reason === 'blocked' ? 'Your browser said no to notifications, so she can’t knock here. Her letters still wait on this page.' : 'She couldn’t set that up in this browser. Her letters still wait on this page.'); }), hush: b => press(b, async () => { await DorisKnock.off(); M.knock = await DorisKnock.can(); render(); }),
  shopfix: b => press(b, () => Api.mendShop(b.dataset.fix, b.dataset.on === '1')),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) DO[b.dataset.do]?.(b); if (e.target.closest('#sound')) { S.sound = !S.sound; const so = $('#sound'); so.setAttribute('aria-pressed', S.sound); so.textContent = S.sound ? 'Sound on' : 'Sound off'; if (!S.sound) hush(); } if (e.target.id === 'zoom') e.target.close(); });
document.addEventListener('input', e => { if (e.target.id === 'text') { S.draft = e.target.value; if (S.err) { S.err = ''; e.target.removeAttribute('aria-invalid'); $('#linkerr').textContent = ''; shown = 'start\u0000start' + JSON.stringify(parts.start()); } } if (e.target.name === 'what') S.pick = e.target.value; });
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'say') {
    if (S.looking) return; const v = $('#text').value.trim(), link = Words.linkIn(v); S.draft = v;
    S.err = !v ? 'Paste your website’s link first, like https://yoursite.com' : !link ? 'That isn’t a web address. It should look like https://yoursite.com' : ''; if (S.err) { render(); $('#text').focus(); return; }
    S.putOn = false; send(v);
  }
  if (e.target.id === 'house') press($('button', e.target), () => Api.morning(S.pick), () => { soon(); });
  if (e.target.id === 'ask') { const q = $('#question'), v = q.value.trim(); if (!v) return q.focus(); q.value = ''; Api.say(v).then(() => soon()).catch(err => word(err.message)); }
});
$('#go').onclick = b => press(b.currentTarget, Api.shopping, openChat);
$('#testdemo').onclick = b => { const t = b.currentTarget; expect(); press(t, Api.testShop); };
$('#why').onclick = () => Api.say('What went wrong? What did you see on the page?').then(() => soon()).catch(e => word(e.message));
$('#again').onclick = () => { if (state?.siteTest) { closeChat(); return send('I have fixed it. Try again please!'); } Api.say('I have fixed it. Try again please!').then(() => soon()).catch(e => word(e.message)); };
$('#word .x').onclick = () => { $('#word').hidden = true; };
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#asker').open && !$('#zoom').open) closeChat(); });
addEventListener('hashchange', () => render(true)); addEventListener('popstate', () => render(true));
document.addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.closest('.pic')) i.closest('.pic').hidden = true; }, true);   // a picture that's gone leaves no hole
poll();
