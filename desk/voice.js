// Doris's voice: Deepgram text-to-speech through a Fly.io Sprites connector (no key on this machine).
// Only lines the server marked as hers (from her shopping, never answers to a visitor's question) are spoken.
// Audio of a line is kept, so a repeated line costs nothing; new audio has a daily limit.
// If Deepgram is not allowed, not connected or fails, the page carries on in text.
'use strict';
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const VOICE = process.env.DORIS_VOICE || 'aura-2-pandora-en';   // a British voice
let gateway = null, checked = 0;
function find() {
  return new Promise(done => execFile('sprite-env', ['connectors', 'find', 'deepgram'], { timeout: 20000 }, (e, out) => {
    try { const j = JSON.parse(out); done(j.match === 'connected' ? j.connector?.gateway_base_url || null : null); } catch { done(null); }
  }));
}
async function connected() { if (Date.now() - checked > 60000) { checked = Date.now(); gateway = await find(); } return gateway; }

function create(DATA) {
  const dir = path.join(DATA, 'voice'); fs.mkdirSync(dir, { recursive: true });
  const fileFor = text => path.join(dir, crypto.createHash('sha256').update(VOICE + '\n' + text).digest('hex').slice(0, 32) + '.mp3');
  // returns { mp3 } or { error, status }
  async function speak(text, allowNew) {
    const f = fileFor(text);
    if (fs.existsSync(f)) return { mp3: fs.readFileSync(f), cached: true };
    const base = await connected(); if (!base) return { status: 503, error: 'voice is off' };
    if (!allowNew()) return { status: 429, error: 'daily voice limit reached' };
    const t0 = Date.now();
    try {
      const r = await fetch(base.replace(/\/$/, '') + `/v1/speak?model=${encodeURIComponent(VOICE)}&encoding=mp3`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: text.slice(0, 1900) }), signal: AbortSignal.timeout(30000) });
      const buf = Buffer.from(await r.arrayBuffer());
      if (!r.ok || !/audio/.test(r.headers.get('content-type') || '')) { console.error('deepgram', r.status, buf.toString('utf8', 0, 200).replace(/https?:\/\/\S+/g, '')); return { status: 502, error: `Deepgram answered ${r.status}` }; }
      fs.writeFileSync(f, buf); console.log('voice: new line', buf.length, 'bytes in', Date.now() - t0, 'ms');
      return { mp3: buf, cached: false, ms: Date.now() - t0 };
    } catch (e) { console.error('deepgram failed:', e.message); return { status: 502, error: 'Deepgram did not answer' }; }
  }
  return { speak, connected, VOICE };
}
module.exports = { create, connected, VOICE };
