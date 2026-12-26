// Runs on YOUR computer (Windows, Mac or Linux) and drives the whole test through Fly.io's own `fly` command.
// Usage: node run.mjs check | setup | run 1 | run 2 | run 3 | inside | summary | finish
//        add  --org NAME  and  --sprite NAME  to change the defaults.
// It never sees a key. Everything it prints is also saved in logs/, because a rewind wipes the Sprite's own logs.
import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)); process.chdir(here);
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv.splice(i, 2)[1]; };
const ORG = opt('org', 'maazi_mahrez'), SPRITE = opt('sprite', 'mcp-doris-computer'), [what, n] = argv;
if (!/doris-computer/.test(SPRITE)) { console.error('This test only touches a Sprite with doris-computer in its name.'); process.exit(2); }
const exe = process.platform === 'win32' ? '.exe' : '', FLY = [process.env.DORIS_FLY, 'fly', path.join(os.homedir(), '.fly', 'bin', 'fly' + exe), path.join(os.homedir(), '.fly', 'bin', 'flyctl' + exe)].filter(Boolean).find(f => spawnSync(f, ['version'], { encoding: 'utf8' }).status === 0);
if (!FLY) { console.error("Fly.io's command line tool isn't installed, or this window was opened before it was. Install it, open a new window and try again."); process.exit(2); }
fs.mkdirSync('logs', { recursive: true }); let log = null; const sec = ms => (ms / 1000).toFixed(1) + 's';
const say = t => { console.log(t); if (log) fs.appendFileSync(log, t + '\n'); };
const fly = (args, { quiet = false, limit = 600000, input } = {}) => { const t = Date.now(), r = spawnSync(FLY, args, { encoding: 'utf8', timeout: limit, maxBuffer: 64e6, input: input ?? '' });
  const o = { code: r.status, out: r.stdout || '', err: (r.stderr || '') + (r.error ? '\n' + r.error.message : ''), ms: Date.now() - t };
  if (!quiet) { say(`$ fly ${args.join(' ')}`); if (o.out.trim()) say(o.out.trimEnd()); if (o.err.trim()) say(o.err.trimEnd()); say(`  (exit ${o.code}, ${sec(o.ms)})`); } return o; };
const at = ['-o', ORG, '-s', SPRITE], exec = (cmd, o = {}) => fly(['sprites', 'exec', ...at, '--no-stdin', '--no-port-forward', '--timeout', o.t || '5m', '--', ...cmd], o);
const stop = m => { say(`STOPPED: ${m}`); process.exit(1); };
const stage = (s, label) => { const r = exec(['bash', 'doris/doris.sh', s, label]); return { ...r, pass: r.code === 0 && r.out.includes(`RESULT ${s} ${label} PASS`) }; };
const walk = (x, f) => { if (x && typeof x === 'object') { if (f(x)) return x; for (const v of Object.values(x)) { const r = walk(v, f); if (r) return r; } } return null; };
const named = comment => { const l = fly(['sprites', 'checkpoint', 'list', ...at, '--json'], { quiet: true }); try { return walk(JSON.parse(l.out), x => x.comment === comment)?.id; } catch { say(l.out + l.err); } }; // finds a save by the words it was given, never by guessing
const save = comment => { const r = fly(['sprites', 'checkpoint', 'create', ...at, '--comment', comment, '--json']); if (r.code !== 0) stop('the save failed, nothing was rewound');
  let id = named(comment);
  id = id || (r.out.match(/\bv\d+\b/) || [])[0]; if (!id) { stop('the save worked but its number was not found, so nothing was rewound'); } say(`  saved as ${id}`); return { id, ms: r.ms }; };
const back = t0 => { for (let i = 0; i < 60; i++) { if (exec(['true'], { quiet: true, t: '20s', limit: 25000 }).code === 0) { say(`  the Sprite answers again after ${sec(Date.now() - t0)}`); return Date.now() - t0; } nap(500); } stop('the Sprite did not answer within a few minutes of the rewind'); };
const keep = (k, v) => { const f = 'logs/summary.json', s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {}; s[k] = { ...v, at: new Date().toISOString() }; fs.writeFileSync(f, JSON.stringify(s, null, 1)); };
const nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const start = name => { log = `logs/${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`; say(`== ${name}  ${SPRITE} in ${ORG}  ${new Date().toISOString()}`); };

if (what === 'check') { start('check'); fly(['version']); const r = fly(['sprites', 'list', '-o', ORG]); if (r.code !== 0) stop('fly cannot list the Sprites. Sign in with: fly auth login'); fly(['sprites', 'info', '-o', ORG, SPRITE]); }
else if (what === 'setup') { start('setup');
  for (const f of ['doris.sh', 'site.js', 'visit.js', 'rewinder.js', 'package.json']) { // sent as plain text through the command itself, then checked
    const body = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'), sum = createHash('sha256').update(body).digest('hex');
    const r = fly(['sprites', 'exec', ...at, '--stdin', '--no-port-forward', '--timeout', '1m', '--', 'bash', '-c', `mkdir -p doris && base64 -d > doris/${f} && sha256sum doris/${f}`], { input: Buffer.from(body).toString('base64') + '\n' });
    if (r.code !== 0 || !r.out.includes(sum)) stop(`${f} did not arrive whole`); }
  exec(['bash', 'doris/doris.sh', 'look']);
  const r = exec(['bash', 'doris/doris.sh', 'setup'], { t: '10m', limit: 660000 }); if (r.code !== 0 || !r.out.includes('RESULT setup PASS')) stop('the browser did not install, see above'); keep('setup', { pass: true, ms: r.ms }); }
else if (what === 'run') { if (!/^[123]$/.test(n || '')) stop('say which run: 1, 2 or 3'); const label = 'run' + n; start(label);
  const a = stage('before', label); if (!a.pass) stop('she could not fill her basket, so there is nothing to save yet');
  const s = save(`doris ${label} ${Date.now()}`);
  const b = stage('change', label); if (!b.pass) stop('the changes did not go through, so a rewind would prove nothing');
  const t0 = Date.now(), r = fly(['sprites', 'checkpoint', 'restore', s.id, '-o', ORG, '-s', SPRITE, '--yes', '--json']); if (r.code !== 0) say('NOTE  the rewind command gave an error, checking what really happened');
  const ready = back(t0), c = stage('after', label);
  say(`VERDICT ${label} ${c.pass ? 'PASS' : 'FAIL'}  save ${sec(s.ms)}, rewind until usable ${sec(ready)}`); keep(label, { pass: c.pass, checkpoint: s.id, saveMs: s.ms, rewindMs: ready }); process.exitCode = c.pass ? 0 : 1; }
else if (what === 'inside') { start('inside'); const found = {};
  const round = async (label, saveIt, rewindIt) => { say(`-- ${label}`); const a = stage('before', label); if (!a.pass) return 'could not start';
    const as = `${label}-${Date.now()}`, s = saveIt(as), to = named(as); if (s.code !== 0) return 'cannot save from inside'; if (!to) return 'saved from inside, but the save number was not found, so no rewind was tried';
    const b = stage('change', label); if (!b.pass) return 'the changes did not go through'; const t0 = Date.now(); rewindIt(to); back(t0); let gone = false; for (let i = 0; i < 40 && !gone; i++) { gone = exec(['test', '!', '-e', 'doris/data/changed-after-save.txt'], { quiet: true, t: '20s', limit: 25000 }).code === 0; if (!gone) nap(1000); } const ms = Date.now() - t0; if (!gone) return 'the rewind command ran, but the machine never went back';
    const c = stage('after', label); return c.pass ? `works, usable again after ${sec(ms)}` : 'did not bring her back, see the output'; };
  found.shell = await round('inside-shell', as => exec(['sprite-env', 'checkpoints', 'create', '--comment', as]), to => exec(['sprite-env', 'checkpoints', 'restore', to]));
  say('-- registering the small rewind service'); fly(['sprites', 'services', 'register', ...at, 'rewinder', '--', 'bash', '/home/sprite/doris/doris.sh', 'rewinder']); fly(['sprites', 'services', 'status', '-o', ORG, '-s', SPRITE, 'rewinder']);
  found.service = await round('inside-service', as => exec(['curl', '-sSf', '-m', '120', '-X', 'POST', `http://127.0.0.1:4174/save?as=${as}`]), to => exec(['curl', '-sS', '-m', '120', '-X', 'POST', `http://127.0.0.1:4174/rewind?to=${to}`]));
  fly(['sprites', 'services', 'logs', '-o', ORG, '-s', SPRITE, 'rewinder', '--no-tail'], { limit: 60000 });
  say(`VERDICT inside  from a shell: ${found.shell}`); say(`VERDICT inside  from a service: ${found.service}`); keep('inside', found); }
else if (what === 'summary') { console.log(fs.existsSync('logs/summary.json') ? fs.readFileSync('logs/summary.json', 'utf8') : 'nothing has run yet'); }
else if (what === 'finish') { start('finish'); fly(['sprites', 'services', 'unregister', '-o', ORG, '-s', SPRITE, 'rewinder', '--yes']); fly(['sprites', 'usage', '-o', ORG, SPRITE, '--json']); fly(['sprites', 'usage', '-o', ORG, SPRITE]); fly(['sprites', 'suspend', '-o', ORG, SPRITE]); fly(['sprites', 'info', '-o', ORG, SPRITE]); }
else { console.log('Usage: node run.mjs check | setup | run 1 | run 2 | run 3 | inside | summary | finish'); process.exit(2); }
