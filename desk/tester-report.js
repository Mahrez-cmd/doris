// The site test's report, made only from the test result: problems worst first (each with a picture where there
// is one, the steps to see it again and how often it was seen), what worked fine, the save and the rewinds,
// her impressions marked as opinions, and the recheck. Nothing a visitor typed is in it, and no visitor key.
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SEV = { 1: 'Serious', 2: 'Should fix', 3: 'Worth fixing' };

// shown: turns an internal address into what the visitor would recognise (e.g. drops her private copy's key)
function build(r, { site, shown = s => s, recheck = null, pictures = {} } = {}) {
  const P = s => esc(shown(s));
  const img = key => pictures[key] ? `<img src="${pictures[key]}" style="max-width:100%;max-height:420px;border:2px solid #2d1b3a;border-radius:8px;margin-top:6px">` : '';
  const rows = r.problems.map((p, i) => `<div class="prob"><h3>${i + 1}. ${P(p.what)}</h3>
    <p><b>${SEV[p.severity] || ''}</b> · where: <code>${P(p.where)}</code>${p.fromSave ? ` · seen <b>${p.seen} of ${p.tries}</b> times from the same save` : ''}</p>
    <p>To see it again: ${P(p.repeat)}.</p>${img(p.key)}</div>`).join('') || '<p>She found no problems she could show again.</p>';
  const form = r.form ? `<h2>The save and the tries</h2>
    <p>On <code>${P(r.form.path)}</code> she saved her whole computer once (save ${esc(r.form.save.id)}, ${esc(r.form.save.ms)} ms), then tried the form ${r.form.results.length} ways, rewinding to that same save ${r.form.rewinds.length} times (average ${(r.form.rewinds.reduce((a, x) => a + x.ms, 0) / Math.max(1, r.form.rewinds.length) / 1000).toFixed(1)} s each; a new boot every time: ${r.form.rewinds.every(x => x.newBoot) ? 'yes' : 'no'}).</p>
    <table><tr><th>#</th><th>Try</th><th>What she did</th><th>What she saw</th></tr>${r.form.results.map(x => `<tr><td>${x.n}</td><td>${esc(x.title)}${x.again ? ' (again)' : ''}</td><td>${esc(x.how)}</td><td>${x.problems.length ? P(x.problems.map(q => q.what).join('; ')) : 'fine'}</td></tr>`).join('')}</table>
    <p class="note">A rewind puts her computer back, not the website's own server: anything the site stored during her tries (a booking, an order, a message) is still stored. Each try used its own made-up details.</p>` : '<p>She found no form she could try.</p>';
  const fine = r.form?.fine?.length ? `<h2>What worked fine</h2><ul>${r.form.fine.map(f => `<li>${esc(f.title)}: she ${esc(f.how)}</li>`).join('')}</ul>` : '';
  const couldnt = r.couldnt?.length ? `<h2>What she couldn't try</h2><p>Not problems with the site: things she couldn't test.</p><ul>${r.couldnt.map(c => `<li>${esc(c.title)}: ${P(c.why)}</li>`).join('')}</ul>` : '';
  const imp = (r.impressions || []).filter(i => i.said).length ? `<h2>Her impressions (opinions, not facts)</h2><ul>${r.impressions.filter(i => i.said).map(i => `<li><code>${P(i.path)}</code>: “${esc(i.said)}”</li>`).join('')}</ul>` : (r.impressions || []).some(i => i.error) ? '<h2>Her impressions</h2><p>None this time: the AI she forms them with was not available. The problems above don\'t depend on it.</p>' : '';
  const rc = recheck ? `<h2>After the fix</h2><table><tr><th>Now</th><th>Problem</th><th>Where</th></tr>${recheck.verdicts.map(v => `<tr><td><b>${esc(v.now)}</b></td><td>${P(v.what)}</td><td><code>${P(v.where)}</code></td></tr>`).join('')}</table>` : '';
  const pages = `<h2>Pages she looked at</h2><p>${r.pages.map(p => `<code>${P(p.path)}</code> ${p.status ?? ''}`).join(' · ')}${r.notVisited ? ` · ${r.notVisited} more not visited (the cap)` : ''}</p>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{font:13px/1.45 Georgia,serif;color:#2d1b3a}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:22px 0 6px;border-bottom:2px dashed #c0392b}h3{font-size:14px;margin:0 0 4px}
  .prob{border:2px solid #2d1b3a;border-radius:10px;padding:10px 12px;margin:10px 0;page-break-inside:avoid}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}
  code{font-size:12px}.note{background:#fff4d6;padding:8px;border-radius:6px}.foot{margin-top:24px;font-size:11px;color:#666}</style></head><body>
  <h1>Doris tried ${esc(site || 'your site')}</h1><p>${esc(new Date(r.at).toISOString().slice(0, 16).replace('T', ' '))} UTC · ${Math.round(r.ms / 1000)} s · ${r.problems.length} problem${r.problems.length === 1 ? '' : 's'}</p>
  ${r.botCheck ? `<p class="note">The site's bot check turned her away at <code>${P(r.botCheck.path)}</code> (answer ${esc(r.botCheck.status)}). She did not try to get past it, so nothing on the site was tested.</p>` : ''}
  <h2>Problems, worst first</h2>${rows}${fine}${couldnt}${form}${imp}${rc}${pages}
  <p class="foot">Made only from the test's own log. Nothing a visitor typed is included. Brain: Gemini (impressions only); every problem above comes from what was on the screen or what the site answered.</p></body></html>`;
}
module.exports = { build };
