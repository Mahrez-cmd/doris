// A stand-in for her computer, ONLY for the crowd test (limits and the queue): it answers at once with one plain
// page, no form and no links, so a "site test" takes seconds. It never opens anything. Never used by the live page.
// Usage: FAKE_PORT=8096 FAKE_DELAY=500 node desk/test-fake-hands.js
'use strict';
const http = require('http');
const DELAY = Number(process.env.FAKE_DELAY || 500);
const look = { open: true, title: 'A plain page', text: 'Hello. A plain page.', elements: [], address: '/', hash: 'plain' };
const facts = { width: 1000, links: [], unlabelled: [], nameless: 0, sideways: false, scrollWidth: 1000, cutOff: [], tiny: [], tinyCount: 0 };
const nap = ms => new Promise(ok => setTimeout(ok, ms));
const routes = {
  'GET /status': async () => ({ ok: true, boot: 'stand-in', open: true }),
  'POST /open': async () => { await nap(DELAY); return { ok: true, status: 200, ms: 20, look, signals: [] }; },
  'POST /survey': async () => ({ ok: true, facts, jpeg: 'AAAA', png: 'AAAA' }),
  'POST /shot': async () => ({ ok: true, jpeg: 'AAAA', places: [], size: {} }),
  'POST /look': async () => ({ ok: true, look }),
  'POST /forget': async () => ({ ok: true }), 'POST /close': async () => ({ ok: true }),
};
http.createServer((req, res) => { req.resume(); req.on('end', async () => { const f = routes[`${req.method} ${new URL(req.url, 'http://x').pathname}`]; const out = f ? await f() : { ok: false, error: 'unknown' }; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); }); })
  .listen(Number(process.env.FAKE_PORT || 8096), () => console.log('stand-in computer ready'));
