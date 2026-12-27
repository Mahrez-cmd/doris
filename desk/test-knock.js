// Her knock (a browser notification), on any computer: the encryption against the worked example in RFC 8291, the
// signed pass, which addresses may be called, and what happens when a browser is gone. Nothing is sent anywhere.
// Usage: node desk/test-knock.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { create, encrypt, serviceOk } = require('./knock');
const checks = []; const check = (ok, what) => { checks.push(!!ok); console.log(ok ? 'PASS' : 'FAIL', what); }; console.error = () => {};
const un = s => Buffer.from(s, 'base64url');
(async () => {
  // RFC 8291, section 5: the same text, keys and salt must give the same bytes
  const out = encrypt('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { key: un('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: un('DGv6ra1nlYgDCS1FRnbzlw') });
  check(out.toString('base64url') === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'encrypted exactly as the standard\'s own example');
  // a pretend browser that can open what it is sent
  const br = crypto.createECDH('prime256v1'); br.generateKeys(); const auth = crypto.randomBytes(16);
  const open = b => { const salt = b.subarray(0, 16), n = b[20], pub = b.subarray(21, 21 + n), body = b.subarray(21 + n), h = (k, s, i, l) => Buffer.from(crypto.hkdfSync('sha256', k, s, i, l)); const ikm = h(br.computeSecret(pub), auth, Buffer.concat([Buffer.from('WebPush: info\0'), br.getPublicKey(), pub]), 32); const d = crypto.createDecipheriv('aes-128-gcm', h(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), h(ikm, salt, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(body.subarray(-16)); return Buffer.concat([d.update(body.subarray(0, -16)), d.final()]).subarray(0, -1).toString(); };
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'knock-')); let status = 201; const calls = [];
  const K = create({ DATA, send: async (u, o) => { calls.push([u, o]); return { ok: status < 300, status }; } }), V = 'a1b2c3d4e5f60718', sub = e => ({ endpoint: e, keys: { p256dh: br.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } });
  check(K.on(V, sub('https://fcm.googleapis.com/fcm/send/abc')).ok && K.devices(V) === 1, 'a browser that says yes is kept'); K.on(V, sub('https://fcm.googleapis.com/fcm/send/abc')); check(K.devices(V) === 1, 'once, not twice');
  await K.knock(V, { title: 'Doris: "Book" does nothing when I press it', body: 'My letter is on your page.', open: '/#letter' });
  const [url, o] = calls[0], note = JSON.parse(open(o.body)); check(note.title.includes('"Book" does nothing') && note.open === '/#letter', 'the browser can read the knock'); check(!o.body.includes('Book'), 'and nobody on the way can');
  const [, t, k] = o.headers.authorization.match(/^vapid t=([\w.-]+), k=([\w-]+)$/), [h, c, sig] = t.split('.'), claims = JSON.parse(un(c)), raw = un(k), key = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
  check(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, un(sig)) && claims.aud === new URL(url).origin && claims.exp - Date.now() / 1000 < 86400 && k === K.publicKey, 'signed by this front desk, for that push service, for less than a day');
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://a:b@fcm.googleapis.com/x', 'https://metadata.internal/x']) check(!serviceOk(bad) && !K.on(V, sub(bad)).ok, `never called: ${bad}`);
  for (const good of ['https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) check(serviceOk(good), `a real push service: ${new URL(good).hostname}`);
  check(!K.on(V, { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'AAAA', auth: 'AAAA' } }).ok, 'a broken key is refused');
  check(create({ DATA }).publicKey === K.publicKey, 'the same key after a restart, so browsers stay connected');
  status = 500; await K.knock(V, { title: 'x' }); check(K.devices(V) === 1, 'a push service with a bad day: the browser is kept'); status = 410; await K.knock(V, { title: 'x' }); check(K.devices(V) === 0, 'a browser that is gone is dropped');
  for (let i = 0; i < 7; i++) K.on(V, sub('https://fcm.googleapis.com/' + i)); check(K.devices(V) === 5, 'five browsers at most'); K.off(V); check(K.devices(V) === 0 && !fs.readdirSync(path.join(DATA, 'knocks')).length, 'switched off: nothing is kept');
  const bad = checks.filter(x => !x).length; console.log(`RESULT knock ${bad ? 'FAIL' : 'PASS'} (${checks.length - bad} of ${checks.length})`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
