// Tests Doris's voice with the real Deepgram connector, without using a visit: speaks one of her real lines from a
// visit record, checks it is audio, that the same line the second time comes from the kept copy, and has Deepgram
// transcribe the audio back so the words can be compared.
// Usage (on the front desk): DORIS_DATA=/tmp/voicetest node desk/test-voice.js VISIT_ID
'use strict';
const fs = require('fs'), path = require('path');
const voiceMod = require('./voice');
const REAL = path.join(__dirname, '..', 'data');
const DATA = process.env.DORIS_DATA || '/tmp/voicetest';
let fails = 0; const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
(async () => {
  const v = JSON.parse(fs.readFileSync(path.join(REAL, 'visits', process.argv[2] + '.json'), 'utf8'));
  const line = v.earlier?.[0]?.complaint || v.complaint || v.steps.find(s => s.say)?.say;
  console.log('her line:', JSON.stringify(line));
  const voice = voiceMod.create(DATA);
  check(!!(await voice.connected()), 'Deepgram connector answers from this Sprite');
  let n = 0; const allow = () => (++n <= 2);
  const a = await voice.speak(line, allow);
  check(!!a.mp3 && !a.cached, `new audio made (${a.mp3?.length} bytes, ${a.ms} ms)${a.error ? ' error: ' + a.error : ''}`);
  if (!a.mp3) process.exit(1);
  check(a.mp3[0] === 0xff || a.mp3.slice(0, 3).toString() === 'ID3', 'it is an MP3 file');
  const b = await voice.speak(line, () => { throw new Error('should not ask for new audio'); });
  check(b.cached && b.mp3.equals(a.mp3), 'the same line again comes from the kept copy, no new audio');
  const c = await voice.speak('A line nobody will allow.', () => false);
  check(c.status === 429, 'over the daily limit, no new audio is made');
  fs.mkdirSync('/tmp/voicetest-out', { recursive: true }); fs.writeFileSync('/tmp/voicetest-out/line.mp3', a.mp3);
  const base = await voice.connected();
  const t = await fetch(base.replace(/\/$/, '') + '/v1/listen?model=nova-3&smart_format=true', { method: 'POST', headers: { 'content-type': 'audio/mpeg' }, body: a.mp3, signal: AbortSignal.timeout(60000) });
  const j = await t.json().catch(() => null);
  const heard = j?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '';
  console.log('Deepgram heard:', JSON.stringify(heard), '| duration', j?.metadata?.duration, 's');
  const words = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const want = words(line), got = new Set(words(heard)); const same = want.filter(w => got.has(w)).length / want.length;
  check(same >= 0.8, `the words heard match her line (${Math.round(same * 100)}% of her words)`);
  console.log(fails ? `RESULT voice FAIL (${fails})` : 'RESULT voice PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.message); process.exit(1); });
