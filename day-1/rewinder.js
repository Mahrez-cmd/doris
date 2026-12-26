// Runs ON the Sprite as a service. Answers one question: can this machine save and rewind ITSELF
// when something asks it to over the web, with no Fly.io key anywhere?
//   POST /save?as=words -> sprite-env checkpoints create, then says which checkpoint it was
//   POST /rewind?to=v3 -> sprite-env checkpoints restore v3
// Test use only: it listens on this machine alone and has no password.
const http = require('http'), { execFile } = require('child_process');
const run = args => new Promise(done => { const t = Date.now(); execFile('sprite-env', args, { timeout: 90000 }, (e, out, err) => done({ args: args.join(' '), code: e ? (e.code ?? 'failed') : 0, ms: Date.now() - t, out, err })); });
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), say = (n, o) => { res.writeHead(n, { 'content-type': 'application/json' }); res.end(JSON.stringify(o, null, 1) + '\n'); };
  if (req.method !== 'POST') return say(200, { ok: true });
  if (url.pathname === '/save') { const as = url.searchParams.get('as') || 'made from inside'; const r = await run(['checkpoints', 'create', '--comment', as]); const l = await run(['checkpoints', 'list']); return say(r.code === 0 ? 200 : 500, { create: r, list: l }); }
  if (url.pathname === '/rewind') { const to = url.searchParams.get('to') || ''; if (!/^[\w-]{1,64}$/.test(to)) return say(400, { error: 'which checkpoint?' });
    console.log('rewinding to', to); const r = await run(['checkpoints', 'restore', to]); console.log(JSON.stringify(r)); return say(r.code === 0 ? 200 : 500, { restore: r }); }
  say(404, { error: 'unknown' });
}).listen(4174, '127.0.0.1', () => console.log('rewinder ready'));
