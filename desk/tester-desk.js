// The front desk's side of Doris the tester: the chat command (paste your site's link), the proof code, the
// one-press test of the jumper shop, the recheck after "I've fixed it", the limits, the knot messages on the page
// and the report in Box. Site tests share Doris's one computer with shopping visits, so they go through the same
// queue (one at a time), but they have their own daily limit and do not use up the 40 shopping visits.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { createSiteTester, summary, recheckSummary } = require('./tester');
const safety = require('./tester-safety');
const report = require('./tester-report');

function create({ DATA, say, hands, visitor, saveVisitor, enqueue, box, pdf, SHOP_INTERNAL, plain }) {
  const LIM = { testsPerDay: Number(process.env.DORIS_TESTS || 8), testsPerVisitor: Number(process.env.DORIS_TESTS_EACH || 3) };
  const SECRET_FILE = path.join(DATA, 'proof-secret');
  if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(24).toString('hex'), { mode: 0o600 });
  const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  const DIR = path.join(DATA, 'tests'); fs.mkdirSync(DIR, { recursive: true });
  const today = () => new Date().toISOString().slice(0, 10);
  const jread = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const days = path.join(DATA, 'days.json');
  const used = vid => { const d = jread(days, {}); return { all: d[`tests ${today()}`] || 0, mine: d[`tests ${today()} ${vid}`] || 0 }; };
  function count(vid) { const d = jread(days, {}); d[`tests ${today()}`] = (d[`tests ${today()}`] || 0) + 1; d[`tests ${today()} ${vid}`] = (d[`tests ${today()} ${vid}`] || 0) + 1; fs.writeFileSync(days + '.tmp', JSON.stringify(d, null, 1)); fs.renameSync(days + '.tmp', days); }
  function allowed(vid) {
    const u = used(vid);
    if (u.all >= LIM.testsPerDay) return `Doris has done all the site tests she can do today (${LIM.testsPerDay}). She'll be back tomorrow.`;
    if (u.mine >= LIM.testsPerVisitor) return `That's your ${LIM.testsPerVisitor} site tests for today (rechecks count too). Come back tomorrow.`;
    return null;
  }
  const WARN = 'Before she starts: Doris fills in forms with made-up details, so she may leave a few made-up entries on your site (a booking, a message, an order that is never paid). A test copy of your site is best. She never pays, never deletes anything, and stops at a login.';
  const codeFor = (vid, host) => safety.codeFor(SECRET, vid, host);
  // shown: what the visitor recognises, without private addresses or her private copy's key
  const shown = (s, job) => String(s ?? '').replace(new RegExp(SHOP_INTERNAL.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'g'), '').replace(/\/v\/[\w-]+/g, '').replace(/^$/, '/');

  function mark(vid, kind) { const v = visitor(vid); v.lastKind = kind; saveVisitor(v); }

  // Chat: a link to someone's own site. Returns true if it was handled here.
  async function chat(vid, text) {
    const m = String(text).match(/https?:\/\/[^\s<>"']+/i); if (!m) return false;
    const chk = await safety.publicAddress(m[0]);
    if (!chk.ok) { say(vid, 'desk', `Doris can't test that address: ${chk.reason}. She only tests public websites.`); return true; }
    const no = allowed(vid); if (no) { say(vid, 'desk', no); return true; }
    const p = await safety.proven({ url: m[0], visitor: vid, secret: SECRET });
    if (!p.ok) {
      const code = p.code || codeFor(vid, chk.host);
      say(vid, 'desk', `To let Doris test ${chk.host}, show her it's yours. Put this on your site's front page:\n<meta name="doris-verify" content="${code}">\nor make a text file at https://${chk.host}/doris-verify.txt containing just:\n${code}\nThen send the link again. (${p.reason}.) The code only works for you and for ${chk.host}.\n${WARN}`, { proof: { host: chk.host, code } });
      return true;
    }
    say(vid, 'desk', `${chk.host} is yours (${p.how}). ${WARN}`);
    mark(vid, 'test'); enqueue({ kind: 'test', vid, url: m[0], host: p.host, site: p.host });
    return true;
  }
  // The one press for judges and anyone without a site: the same full test on the visitor's own jumper shop.
  function demo(vid) {
    const no = allowed(vid); if (no) return say(vid, 'desk', no);
    say(vid, 'you', 'Doris, please test the Jolly Jumpers shop for me.');
    mark(vid, 'test'); enqueue({ kind: 'test', vid, url: `${SHOP_INTERNAL}/v/${vid}/`, host: 'Jolly Jumpers', site: null, demo: true });
  }
  function wantsRecheck(vid) { const v = visitor(vid); return v.lastKind === 'test' && !!v.lastTest; }
  function recheck(vid) {
    const no = allowed(vid); if (no) return say(vid, 'desk', no);
    enqueue({ kind: 'recheck', vid });
  }

  const knot = (vid, e, extra) => {
    if (e.type === 'save') say(vid, 'knot', `She tied a knot: her whole computer saved on ${shown(e.address)} (${e.ms} ms).`, { knot: { e: 'save', id: e.id } });
    if (e.type === 'rewind') say(vid, 'knot', `Unravelled back to the knot (${(e.ms / 1000).toFixed(1)} s, a fresh start).`, { knot: { e: 'rewind', before: e.before, ms: e.ms } });
    if (e.type === 'try') say(vid, 'knot', `Try: ${e.title}${e.again ? ' (again, to be sure)' : ''}. ${e.problems.length ? 'Something went wrong.' : 'Fine.'}`, { knot: { e: 'try', try: e.try, again: !!e.again, bad: e.problems.length > 0 } });
    if (e.type === 'bot check') say(vid, 'desk', "The site's bot check turned her away. She won't try to get past it.");
    if (e.type === 'form found') say(vid, 'knot', `She found a form on the way: ${shown(e.path)}.`, { knot: { e: 'found' } });
  };

  async function run(job) {
    // check again before each test: still allowed, still proven, still public
    if (job.site) { const p = await safety.proven({ url: job.url, visitor: job.vid, secret: SECRET }); if (!p.ok) return say(job.vid, 'desk', `Doris didn't start: ${p.reason}.`); }
    count(job.vid);
    const vid = job.vid, id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12) + '-' + crypto.randomBytes(2).toString('hex');
    const profile = 'tester-' + id;
    const t = createSiteTester({ hands, log: e => knot(vid, e) });
    let r, rc = null, before = null;
    if (job.kind === 'recheck') {
      before = jread(path.join(DIR, visitor(vid).lastTest + '.json'), null); if (!before) return say(vid, 'desk', 'There is no earlier test to check again.');
      say(vid, 'doris', `Right, checking ${before.host} again: the problems from last time, the form the normal way, and anything new.`);
      rc = await t.recheck({ before: before.result, profile, site: before.site }); r = rc.after;
      say(vid, 'doris', shown(recheckSummary(rc.verdicts)));
    } else {
      say(vid, 'doris', `Testing ${job.host}: I'll look round, find a form, tie a knot there and try it every way I can think of.`);
      r = await t.run({ start: job.url, profile, site: job.site, tries: job.site ? ['normal', 'empty', 'email', 'long', 'accents', 'twice'] : undefined });
      say(vid, 'doris', shown(summary(r)));
    }
    const pictures = {}; for (const p of r.problems) if (p.picture) pictures[p.key] = p.picture;
    const strip = x => JSON.parse(JSON.stringify(x, (k, v) => ['png', 'jpeg', 'picture'].includes(k) ? undefined : v));
    const rec = { id, kind: job.kind, host: before?.host || job.host, site: before?.site ?? job.site, demo: before?.demo ?? !!job.demo, start: r.start, result: strip(r), recheckOf: before?.id || null, verdicts: rc ? strip(rc.verdicts) : null };
    fs.writeFileSync(path.join(DIR, id + '.json'), JSON.stringify(rec, null, 1));
    const v = visitor(vid); if (job.kind === 'test') v.lastTest = id; saveVisitor(v);
    // the report in Box, made only from the result
    try {
      const html = report.build(r, { site: rec.host, shown: s => shown(s), recheck: rc, pictures });
      const file = await pdf(html); fs.mkdirSync(path.join(DATA, 'reports'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'reports', `test-${id}.pdf`), file);
      const files = [{ name: 'report.pdf', data: file, type: 'application/pdf', replace: true }, { name: 'notes.json', data: JSON.stringify({ ...rec, start: shown(rec.start) }, (k, val) => typeof val === 'string' ? shown(val) : val, 1), type: 'application/json', replace: true }];
      let n = 0; for (const p of r.problems) if (p.picture && n < 20) { const [, mime, b64] = p.picture.match(/^data:(image\/\w+);base64,(.*)$/) || []; if (b64) files.push({ name: `problem-${++n}.${mime.endsWith('png') ? 'png' : 'jpg'}`, data: Buffer.from(b64, 'base64'), type: mime }); }
      const b = await box.saveFiles(`site test ${id}`, files);
      say(vid, 'desk', b.ok ? `Her report (PDF, with pictures) is saved in the shopkeeper's Box: ${b.folderName}.` : `Her report is made, but Box said no: ${plain(b.reason)}.`);
    } catch (e) { say(vid, 'desk', `Her report could not be made: ${plain(e)}`); }
  }
  return { chat, demo, recheck, wantsRecheck, run, LIM, used, codeFor };
}
module.exports = { create };
