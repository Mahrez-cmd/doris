// Doris's knock: an ordinary browser notification that says a letter is waiting, with her page closed.
// It is the browsers' own free push service (Web Push), so there is no account, no key to buy and no email address.
// The visitor's browser gives an address at its maker's push service; the message is encrypted for that one browser
// (RFC 8291), so the push service can't read it, and signed with this front desk's own key pair (VAPID, RFC 8292).
// Kept for each visitor: only those addresses, until they switch it off, forget their site, or the browser says it's gone.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const b64 = b => Buffer.from(b).toString('base64url'), un64 = s => Buffer.from(String(s || ''), 'base64url');
// only the push services of the browsers themselves: the address comes from outside, so nothing else is ever called
const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([\w-]+\.)?push\.apple\.com$/, /^[\w-]+\.notify\.windows\.com$/];
const serviceOk = e => { try { const u = new URL(e); return u.protocol === 'https:' && !u.port && !u.username && SERVICES.some(r => r.test(u.hostname)); } catch { return false; } };
const DEVICES = 5;

// text encrypted for one browser: p256dh and auth are what that browser gave. The key and salt are made fresh each time.
function encrypt(text, { p256dh, auth }, { key = null, salt = crypto.randomBytes(16) } = {}) {
  const ecdh = crypto.createECDH('prime256v1'); if (key) ecdh.setPrivateKey(key); else ecdh.generateKeys();
  const theirs = un64(p256dh), mine = ecdh.getPublicKey(), shared = ecdh.computeSecret(theirs);
  const hkdf = (secret, s, info, n) => Buffer.from(crypto.hkdfSync('sha256', secret, s, info, n));
  const ikm = hkdf(shared, un64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32);
  const cek = hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce), body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = mine.length;
  return Buffer.concat([head, mine, body]);
}

function create({ DATA, contact = 'https://doris-front-desk-calqa.sprites.app', send = fetch }) {
  const dir = path.join(DATA, 'knocks'); fs.mkdirSync(dir, { recursive: true });
  const KEYS = path.join(DATA, 'knock-keys.json');
  if (!fs.existsSync(KEYS)) fs.writeFileSync(KEYS, JSON.stringify(crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })), { mode: 0o600 });
  const jwk = JSON.parse(fs.readFileSync(KEYS, 'utf8')), priv = crypto.createPrivateKey({ key: jwk, format: 'jwk' }), publicKey = b64(Buffer.concat([Buffer.from([4]), un64(jwk.x), un64(jwk.y)]));
  const file = vid => path.join(dir, vid.replace(/[^a-f0-9]/g, '') + '.json');
  const load = vid => { try { return JSON.parse(fs.readFileSync(file(vid), 'utf8')); } catch { return []; } };
  const store = (vid, l) => { if (l.length) fs.writeFileSync(file(vid), JSON.stringify(l), { mode: 0o600 }); else try { fs.unlinkSync(file(vid)); } catch {} };
  function on(vid, sub) {
    const s = { endpoint: String(sub?.endpoint || '').slice(0, 1000), p256dh: String(sub?.keys?.p256dh || ''), auth: String(sub?.keys?.auth || '') };
    if (!serviceOk(s.endpoint) || un64(s.p256dh).length !== 65 || un64(s.p256dh)[0] !== 4 || un64(s.auth).length !== 16) return { ok: false, reason: 'that is not a browser she can knock on' };
    store(vid, [...load(vid).filter(x => x.endpoint !== s.endpoint), { ...s, at: new Date().toISOString() }].slice(-DEVICES)); return { ok: true, devices: load(vid).length };
  }
  const off = (vid, endpoint) => { store(vid, endpoint ? load(vid).filter(x => x.endpoint !== endpoint) : []); return { ok: true, devices: load(vid).length }; };
  function pass(endpoint) {   // the signed note that says who is knocking, good for 12 hours at that one push service
    const h = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), c = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact }));
    return `${h}.${c}.${b64(crypto.sign('sha256', Buffer.from(`${h}.${c}`), { key: priv, dsaEncoding: 'ieee-p1363' }))}`;
  }
  // note: { title, body, open }. Never throws: a knock that fails changes nothing else, the letter is on her page.
  async function knock(vid, note) {
    let sent = 0; const text = JSON.stringify({ title: String(note.title).slice(0, 120), body: String(note.body || '').slice(0, 300), open: note.open || '/' });
    for (const s of load(vid)) {
      try {
        const r = await send(s.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { authorization: `vapid t=${pass(s.endpoint)}, k=${publicKey}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'normal' }, body: encrypt(text, s) });
        if (r.ok) sent++; else if (r.status === 404 || r.status === 410) off(vid, s.endpoint); else console.error('knock: the push service answered', r.status);
      } catch (e) { console.error('knock failed:', e.message); }
    }
    return { sent };
  }
  return { on, off, knock, publicKey, devices: vid => load(vid).length };
}
module.exports = { create, encrypt, serviceOk };
