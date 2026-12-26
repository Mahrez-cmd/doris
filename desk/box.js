// Box: keeps each finished visit's screenshots and notes in the shopkeeper's Box account,
// through a Fly.io Sprites connector (no key on this machine). If Box is not connected, nothing happens
// and Doris carries on: Box is a nice extra, never a requirement.
'use strict';
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path');

let gateway = null, checked = 0;
function find() {
  return new Promise(done => execFile('sprite-env', ['connectors', 'find', 'box', '--json'], { timeout: 20000 }, (e, out) => {
    try { const j = JSON.parse(out); const walk = x => { if (x && typeof x === 'object') { if (typeof x.gateway_base_url === 'string') return x.gateway_base_url; for (const v of Object.values(x)) { const r = walk(v); if (r) return r; } } return null; }; done(j.match === 'connection' || j.connections?.length || j.connection ? walk(j) : null); }
    catch { done(null); }
  }));
}
async function connected() { if (Date.now() - checked > 60000) { checked = Date.now(); gateway = await find(); } return gateway; }

async function saveVisit(visit, shotsDir) {
  const base = await connected(); if (!base) return { ok: false, reason: 'Box is not connected' };
  return { ok: false, reason: 'Box upload not written yet' };
}

module.exports = { saveVisit, connected };
