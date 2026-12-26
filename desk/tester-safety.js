// Safety for site tests, checked on the front desk before Doris opens anything, and again before each test.
//  - Public addresses only: http(s), a real host name, and every address it resolves to must be public.
//    Refused: private, loopback, link-local, carrier-grade NAT, multicast, metadata, *.internal, *.local, localhost.
//    Redirects are followed by hand, one hop at a time, and every hop is checked again.
//  - Proof of ownership: a code made for that visitor and that exact host name, placed on the site either as
//    <meta name="doris-verify" content="CODE"> on the front page or as the text file /doris-verify.txt.
//    No proof, no test. The one exception is the practice site named in PRACTICE, and only where the test copy
//    turns it on (DORIS_PRACTICE=1), because its makers invite testers.
'use strict';
const dns = require('dns').promises, net = require('net'), crypto = require('crypto');

// practice sites made for testing practice (test copy only): Testsmith's Toolshop, Spaceducking's Quack & Cart, the Sweet Shop
const PRACTICE = ['with-bugs.practicesoftwaretesting.com', 'practicesoftwaretesting.com', 'www.spaceducking.com', 'sweetshop.netlify.app'];
const practiceOn = () => process.env.DORIS_PRACTICE === '1';

function privateV4(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function privateIp(ip) {
  if (net.isIPv4(ip)) return privateV4(ip);
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return privateIp(x.slice(7));
  return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith('ff') || x.startsWith('64:ff9b') || x.startsWith('2001:db8');
}
const badName = h => !h || h === 'localhost' || /\.(internal|local|localhost|lan|home|corp|intranet)$/i.test(h) || !h.includes('.');

// Returns { ok, host, reason }
async function publicAddress(raw) {
  let u; try { u = new URL(raw); } catch { return { ok: false, reason: 'that is not a web address' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, reason: 'only http and https addresses' };
  if (u.username || u.password) return { ok: false, reason: 'addresses with a name and password in them are refused' };
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(host)) return privateIp(host) ? { ok: false, host, reason: 'that is a private address' } : { ok: false, host, reason: 'please give a host name, not a bare number address' };
  if (badName(host)) return { ok: false, host, reason: 'that is not a public host name' };
  let addrs; try { addrs = await dns.lookup(host, { all: true, verbatim: true }); } catch { return { ok: false, host, reason: 'that host name does not exist' }; }
  if (!addrs.length) return { ok: false, host, reason: 'that host name does not exist' };
  const bad = addrs.find(a => privateIp(a.address));
  if (bad) return { ok: false, host, reason: 'that host name points to a private address' };
  return { ok: true, host, addresses: addrs.map(a => a.address) };
}

// Fetch one page by hand: check the address, follow at most 5 redirects, checking each, staying on the same host.
async function safeGet(raw, { sameHost = true, max = 200000 } = {}) {
  let url = raw; const first = new URL(raw).hostname.toLowerCase();
  for (let hop = 0; hop < 6; hop++) {
    const chk = await publicAddress(url); if (!chk.ok) return { ok: false, reason: chk.reason, url };
    if (sameHost && chk.host !== first) return { ok: false, reason: `it redirects to another site (${chk.host})`, url };
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Doris-the-tester (checking a proof code)' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url).href; continue; }
    const buf = Buffer.from(await r.arrayBuffer()).subarray(0, max);
    return { ok: true, status: r.status, url, text: buf.toString('utf8') };
  }
  return { ok: false, reason: 'too many redirects', url };
}

// The code is made for one visitor and one site: its host, plus the path it lives under if it isn't at the root
// (an app at https://host/apps/shop is proven at /apps/shop, and Doris then stays inside /apps/shop).
const codeFor = (secret, visitor, host, scope = '') => 'doris-' + crypto.createHmac('sha256', secret).update(`${visitor}|${host.toLowerCase()}${scope}`).digest('hex').slice(0, 20);
const scopeOf = url => { const p = new URL(url).pathname.replace(/\/[^/]*\.[a-z0-9]+$/i, '').replace(/\/+$/, ''); return p; };

// Is this visitor allowed to test this site? Returns { ok, host, how, reason, code }
async function proven({ url, visitor, secret, fetcher = safeGet }) {
  const chk = await publicAddress(url); if (!chk.ok) return { ok: false, reason: chk.reason };
  const host = chk.host, scope = scopeOf(url), code = codeFor(secret, visitor, host, scope);
  if (PRACTICE.includes(host)) return practiceOn() ? { ok: true, host, scope, how: 'practice site (its makers invite testers)' } : { ok: false, host, reason: 'that practice site is only used on the test copy' };
  const origin = new URL(url).origin + scope;
  const file = await fetcher(origin + '/doris-verify.txt').catch(e => ({ ok: false, reason: e.message }));
  if (file.ok && file.status === 200 && file.text.split(/\s+/).includes(code)) return { ok: true, host, scope, how: 'doris-verify.txt', code };
  const home = await fetcher(origin + '/').catch(e => ({ ok: false, reason: e.message }));
  if (home.ok && home.status === 200) {
    const metas = [...home.text.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
    if (metas.some(m => /name\s*=\s*["']?doris-verify["']?/i.test(m) && new RegExp(`content\\s*=\\s*["']?${code}["']?`, 'i').test(m))) return { ok: true, host, scope, how: 'meta tag', code };
  }
  if (!home.ok && !file.ok) return { ok: false, host, scope, code, reason: `could not reach the site: ${home.reason || file.reason}` };
  return { ok: false, host, scope, code, reason: 'the proof code was not found on the site' };
}

module.exports = { publicAddress, safeGet, proven, codeFor, scopeOf, privateIp, PRACTICE };
