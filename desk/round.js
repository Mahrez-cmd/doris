// Doris's morning round. Started once a day by a Sprites automation on the front desk (which wakes it if it's asleep):
//   fly sprites automations create -s doris-front-desk morning-round --cron '0 5 * * *' --timeout 3600 --exec -- node /home/sprite/doris/desk/round.js
// It waits for the front desk to be up, asks it to send Doris round every site she looks after, one at a time, and
// stays until the last one is done. A line is printed while it waits, which also keeps the machine awake until then.
'use strict';
const fs = require('fs'), path = require('path');
const DATA = process.env.DORIS_DATA || path.join(__dirname, '..', 'data');
const DESK = 'http://127.0.0.1:' + (process.env.PORT || 8080), DOOR = 'http://127.0.0.1:' + (process.env.PRIVATE_PORT || 8079);
const PAUSE = Number(process.env.DORIS_ROUND_PAUSE_MS || 5000), MAX_MIN = Number(process.env.DORIS_ROUND_MAX_MIN || 50);
const nap = ms => new Promise(ok => setTimeout(ok, ms));
(async () => {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(DESK + '/health')).ok) break; } catch {} await nap(2000); }
  const token = fs.readFileSync(path.join(DATA, 'revisit-token'), 'utf8').trim();
  const ask = async p => { const r = await fetch(DOOR + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-revisit-token': token }, body: '{}' }); if (!r.ok) throw new Error(`the front desk answered ${r.status}`); return r.json(); };
  const { visits } = await ask('/morning'); console.log(new Date().toISOString(), visits ? `morning round: ${visits} site${visits === 1 ? '' : 's'} to visit` : "today's round is already done");
  const end = Date.now() + MAX_MIN * 60000;
  for (;;) { const s = await ask('/morning-left'); if (!s.left) break; if (Date.now() > end) { console.log(`still ${s.left} to go after ${MAX_MIN} minutes: they stay in the line`); process.exit(1); } console.log(new Date().toISOString(), `${s.left} to go`); await nap(PAUSE); }
  console.log(new Date().toISOString(), 'round done'); process.exit(0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
