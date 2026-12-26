// Checks the site-test safety rules without opening any real site: address checks (with real DNS) and the proof code.
'use strict';
const s = require('./tester-safety');
let fails = 0; const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) fails++; };
(async () => {
  for (const u of ['http://127.0.0.1/', 'http://10.0.0.5/', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://[fd00::1]/', 'http://localhost:8080/', 'http://shop--doris-front-desk.sprite.internal/', 'http://printer.local/', 'file:///etc/passwd', 'ftp://example.com/', 'http://user:pw@example.com/', 'http://100.64.1.1/', 'http://192.168.1.1/', 'http://0.0.0.0/', 'http://intranet/'])
    check(!(await s.publicAddress(u)).ok, `refused: ${u}`);
  check((await s.publicAddress('https://example.com/')).ok, 'a public site is allowed: https://example.com/');
  check(!(await s.publicAddress('http://localtest.me/')).ok, 'a public name that points to 127.0.0.1 is refused (localtest.me)');
  check(s.privateIp('::ffff:10.1.2.3') && s.privateIp('fe80::1') && !s.privateIp('8.8.8.8'), 'mapped, link-local and public addresses classed right');
  const secret = 'test-secret', code = s.codeFor(secret, 'visitorA', 'example.com');
  check(code !== s.codeFor(secret, 'visitorB', 'example.com') && code !== s.codeFor(secret, 'visitorA', 'other.example.com'), 'the code differs per visitor and per host');
  const fake = pages => async u => pages[u] ? { ok: true, status: 200, text: pages[u] } : { ok: true, status: 404, text: '' };
  check((await s.proven({ url: 'https://example.com/', visitor: 'visitorA', secret, fetcher: fake({ 'https://example.com/doris-verify.txt': code + '\n' }) })).ok, 'proof by text file');
  check((await s.proven({ url: 'https://example.com/', visitor: 'visitorA', secret, fetcher: fake({ 'https://example.com/': `<head><meta name="doris-verify" content="${code}"></head>` }) })).ok, 'proof by meta tag');
  check(!(await s.proven({ url: 'https://example.com/', visitor: 'visitorB', secret, fetcher: fake({ 'https://example.com/doris-verify.txt': code }) })).ok, "another visitor's code does not count");
  check(!(await s.proven({ url: 'https://example.com/', visitor: 'visitorA', secret, fetcher: fake({}) })).ok, 'no proof, no test');
  const cs = s.codeFor(secret, 'visitorA', 'example.com', '/apps/shop');
  check(s.scopeOf('https://example.com/apps/shop/') === '/apps/shop' && s.scopeOf('https://example.com/') === '' && s.scopeOf('https://example.com/apps/shop/index.html') === '/apps/shop', 'the site path is taken from the link');
  check((await s.proven({ url: 'https://example.com/apps/shop/', visitor: 'visitorA', secret, fetcher: fake({ 'https://example.com/apps/shop/doris-verify.txt': cs }) })).ok, 'an app under a path is proven at its own path');
  check(!(await s.proven({ url: 'https://example.com/apps/other/', visitor: 'visitorA', secret, fetcher: fake({ 'https://example.com/apps/shop/doris-verify.txt': cs }) })).ok, "a code for one path doesn't prove another path");
  delete process.env.DORIS_PRACTICE;
  check(!(await s.proven({ url: 'https://practicesoftwaretesting.com/', visitor: 'v', secret, fetcher: fake({}) })).ok, 'the practice site is refused outside the test copy');
  process.env.DORIS_PRACTICE = '1';
  check((await s.proven({ url: 'https://with-bugs.practicesoftwaretesting.com/', visitor: 'v', secret, fetcher: fake({}) })).ok, 'the practice site is allowed on the test copy');
  console.log(fails ? `RESULT safety FAIL (${fails})` : 'RESULT safety PASS'); process.exit(fails ? 1 : 0);
})();
