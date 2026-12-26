// Doris's second visit, on a later day. Started by a Sprites automation on the front desk:
//   fly sprites automations create -s doris-front-desk second-visit --cron '...' --exec -- node /home/sprite/doris/desk/revisit.js VISITOR_ID
// It waits for the front desk to be up, asks it to send Doris back to that visitor's shop with the same
// browser profile, waits until she is finished and prints the result. Does the shop remember her?
'use strict';
const fs = require('fs'), path = require('path');
const DATA = process.env.DORIS_DATA || path.join(__dirname, '..', 'data');
const vid = process.argv[2]; if (!/^[a-f0-9]{16}$/.test(vid || '')) { console.error('usage: node revisit.js VISITOR_ID'); process.exit(2); }
const token = fs.readFileSync(path.join(DATA, 'revisit-token'), 'utf8').trim();
const DESK = 'http://127.0.0.1:' + (process.env.PORT || 8080);
const nap = ms => new Promise(ok => setTimeout(ok, ms));
(async () => {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(DESK + '/health')).ok) break; } catch {} await nap(2000); }
  const v0 = JSON.parse(fs.readFileSync(path.join(DATA, 'visitors', vid + '.json'), 'utf8')).visits.length;
  const r = await fetch('http://127.0.0.1:' + (process.env.PRIVATE_PORT || 8079) + '/revisit', { method: 'POST', headers: { 'content-type': 'application/json', 'x-revisit-token': token }, body: JSON.stringify({ vid }) });
  console.log(new Date().toISOString(), 'revisit asked:', r.status, await r.text());
  for (let i = 0; i < 300; i++) {
    await nap(3000);
    const v = JSON.parse(fs.readFileSync(path.join(DATA, 'visitors', vid + '.json'), 'utf8'));
    if (v.visits.length > v0) { const rec = JSON.parse(fs.readFileSync(path.join(DATA, 'visits', v.visits.at(-1) + '.json'), 'utf8'));
      if (rec.outcome) { console.log(JSON.stringify({ visit: rec.id, started: rec.started, rememberedHer: rec.rememberedHer, firstScreen: rec.firstScreen, outcome: rec.outcome, complaint: rec.complaint, notes: rec.notes, steps: rec.steps.length }, null, 1)); process.exit(0); } }
  }
  console.log('the second visit did not finish within 15 minutes'); process.exit(1);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
