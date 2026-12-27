// Which of the desk's messages should change the screen. The server marks them with a note; messages kept from before
// it did are recognised by their own words, so an old conversation still opens on the right screen.
'use strict';
const Words = (() => {
  const RULES = [
    ['proof', /^To let Doris test .+, show her it's yours\./],
    ['proven', / is yours \(/],
    ['no address', /^Doris can't test that address: /],
    ['own link', /^Doris only visits the Jolly Jumpers shop/],
    ['limit all', /all the site tests she can do today/],
    ['limit mine', /^(Doris didn't start your test: )?That's your \d+ site tests for today/],
    ['not started', /^Doris didn't start: /],
    ['fault', /^Doris hit a fault on her side|^Something broke on the way: |restarted in the middle of your test again/],
    ['turned away', /^The site's bot check turned her away/],
    ['queue full', /^Doris's queue is full/],
    ['queued', /^Doris is mid-shop for someone else/],
    ['already on it', /^Doris is already on it/],
    ['restarted', /restarted in the middle of your test\. |restarted while you were waiting/],
    ['no test', /^There is no earlier test to check again/],
    ['report', /^Her report (\(PDF|is made|could not be made)/],
  ];
  const worded = m => RULES.find(([, re]) => re.test(m.text))?.[0] || null;
  // two notes cover more than one screen, so there the words decide: a test that didn't start because of a limit, and a second restart
  const noteOf = m => m.from !== 'desk' || m.demo ? null : m.note === 'not started' || m.note === 'restarted' ? worded(m) || m.note : m.note || (m.proof && 'proof') || worded(m);
  // her own words that say a test has begun or ended
  const began = m => m.from !== 'doris' ? null : /^Testing .+: I'll look round/s.test(m.text) ? 'test' : /^Right, checking .+ again: /s.test(m.text) ? 'recheck' : null;
  const hostIn = m => (m.text.match(/^Testing (.+?): I'll look round/s) || m.text.match(/^Right, checking (.+?) again: /s) || [])[1] || '';
  const ended = m => m.from === 'doris' && /^I looked at \d+ page|^I checked again: |^The site's bot check turned me away/.test(m.text);
  // the reason inside a desk message, without the rest of the sentence
  const reasonOf = m => m.reason || (m.text.match(/test that address: (.+?)\. She only/s) || m.text.match(/send the link again\. \((.+?)\.\) The code/s) || m.text.match(/^Doris didn't start: (.+?)\.?$/s) || m.text.match(/fault on her side and stopped: (.+?)\. It didn't/s) || [])[1] || '';
  // the address a pasted link goes on to, when it isn't the one that was typed
  const movedTo = m => (m.text.match(/Your link goes on to (\S+?), so that's/) || [])[1] || '';
  // A link in what someone typed, with or without https:// (the server decides for itself; this only gives quick answers)
  function linkIn(text) {
    const t = String(text || ''), m = t.match(/https?:\/\/[^\s<>"'`]+/i) || t.match(/(?<![\w.@/-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?:[/?#][^\s<>"'`]*)?(?![\w@-])/i);
    if (!m) return null; const raw = m[0].replace(/[.,;:!?'")\]}]+$/, '');
    try { return new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).href; } catch { return null; }
  }
  return { noteOf, began, hostIn, ended, reasonOf, movedTo, linkIn };
})();
if (typeof module !== 'undefined') module.exports = Words;
