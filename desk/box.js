// Box: keeps each finished visit's screenshots and notes in the shopkeeper's Box account,
// through a Fly.io Sprites connector (no key on this machine). If Box is not connected, or a call fails,
// nothing else is affected: Doris carries on. Box is a nice extra, never a requirement.
'use strict';
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path');

const ROOT_NAME = 'Doris visits';
let gateway = null, checked = 0, rootId = null;
function find() {
  return new Promise(done => execFile('sprite-env', ['connectors', 'find', 'box'], { timeout: 20000 }, (e, out) => {
    try { const j = JSON.parse(out); done(j.match === 'connected' ? j.connector?.gateway_base_url || null : null); } catch { done(null); }
  }));
}
async function connected() { if (process.env.DORIS_OFFLINE === '1') return null;   // test servers: no Box, no memory
  if (Date.now() - checked > 60000) { checked = Date.now(); gateway = await find(); } return gateway; }

async function call(base, method, p, body, headers = {}) {
  const r = await fetch(base.replace(/\/$/, '') + p, { method, headers, body, signal: AbortSignal.timeout(60000) });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, ok: r.ok, j, text };
}
async function folder(base, name, parent) {
  const made = await call(base, 'POST', '/2.0/folders', JSON.stringify({ name, parent: { id: parent } }), { 'content-type': 'application/json' });
  if (made.ok) return made.j.id;
  const c = made.j?.context_info?.conflicts; const clash = Array.isArray(c) ? c[0]?.id : c?.id;   // already there
  if (made.status === 409 && clash) return clash;
  throw new Error(`Box folder ${name}: ${made.status} ${made.text.slice(0, 200)}`);
}
// Box takes uploads at its own upload address; the connector serves it at /upload/files/content.
// If a file of that name is already in the folder: a picture is left as it is, a report or notes get a new version.
async function upload(base, parent, name, data, type, replace) {
  const fd = new FormData();
  fd.append('attributes', JSON.stringify({ name, parent: { id: parent } }));
  fd.append('file', new Blob([data], { type }), name);
  const r = await call(base, 'POST', '/upload/files/content', fd);
  if (r.ok) return r.j?.entries?.[0]?.id;
  const c = r.j?.context_info?.conflicts; const clash = Array.isArray(c) ? c[0]?.id : c?.id;
  if (r.status === 409 && clash) {
    if (!replace) return clash;
    const fv = new FormData(); fv.append('attributes', JSON.stringify({ name })); fv.append('file', new Blob([data], { type }), name);
    const v = await call(base, 'POST', `/upload/files/${clash}/content`, fv);
    if (v.ok) return clash;
    throw new Error(`Box new version of ${name}: ${v.status} ${v.text.slice(0, 200)}`);
  }
  throw new Error(`Box upload ${name}: ${r.status} ${r.text.slice(0, 200)}`);
}

// One folder per visit. Called when a go ends (stuck, or done after the fix), so the report grows with the visit.
async function saveVisit(visit, shotsDir, reportPdf) {
  const base = await connected(); if (!base) return { ok: false, reason: 'Box is not connected' };
  try {
    rootId = rootId || await folder(base, ROOT_NAME, '0');
    const folderName = visit.id;
    const id = await folder(base, folderName, rootId);
    const brief = s => ({ n: s.n, action: s.action, label: s.label, address: s.address, changed: s.changed, navigated: s.navigated, shot: s.shot, say: s.say });
    const notes = { id: visit.id, started: visit.started, ended: visit.ended, goal: visit.goal, outcome: visit.outcome, rememberedHer: visit.rememberedHer,
      earlier: (visit.earlier || []).map(e => ({ complaint: e.complaint, outcome: e.outcome, steps: e.steps.map(brief) })), steps: visit.steps.map(brief), notes: visit.notes, rewinds: visit.rewinds };
    let reportId = null;
    if (reportPdf) reportId = await upload(base, id, 'report.pdf', reportPdf, 'application/pdf', true);
    await upload(base, id, 'notes.json', JSON.stringify(notes, null, 1), 'application/json', true);
    let n = 0; for (const f of fs.existsSync(shotsDir) ? fs.readdirSync(shotsDir).filter(f => f.endsWith('.jpg')).slice(0, 80) : []) { await upload(base, id, f, fs.readFileSync(path.join(shotsDir, f)), 'image/jpeg', false); n++; }
    return { ok: true, folderId: id, reportId, folderName: `${ROOT_NAME}/${folderName}`, files: n + 1 + (reportPdf ? 1 : 0) };
  } catch (e) { return { ok: false, reason: e.message }; }
}

// A site test: one folder per test, with its report, its notes and its pictures. files: [{ name, data, type, replace }]
async function saveFiles(folderName, files) {
  const base = await connected(); if (!base) return { ok: false, reason: 'Box is not connected' };
  try {
    rootId = rootId || await folder(base, ROOT_NAME, '0');
    const id = await folder(base, folderName, rootId); let reportId = null;
    for (const f of files) { const fid = await upload(base, id, f.name, f.data, f.type, !!f.replace); if (f.name === 'report.pdf') reportId = fid; }
    return { ok: true, folderId: id, reportId, folderName: `${ROOT_NAME}/${folderName}`, files: files.length };
  } catch (e) { return { ok: false, reason: e.message }; }
}
module.exports = { saveVisit, saveFiles, connected, call };
