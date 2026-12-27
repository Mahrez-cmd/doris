// The page's own files (styles, scripts, fonts, her knitted art) live in desk/page. This serves them, with a long
// cache and an address that changes when any of them does, and sends text compressed: one drawing of Doris is 216 KB
// as it stands and about a fifth of that squeezed.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const DIR = path.join(__dirname, 'page');
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const isText = type => /^text\/|svg|json|manifest/.test(type);
const files = new Map();   // read once, at the start: only names in this folder can ever be asked for
for (const name of fs.readdirSync(DIR).sort()) { const type = TYPES[path.extname(name)]; if (type) files.set(name, { type, data: fs.readFileSync(path.join(DIR, name)) }); }
const version = (() => { const h = crypto.createHash('sha256'); for (const [n, f] of files) h.update(n).update(f.data); return h.digest('hex').slice(0, 10); })();

// squeezed once and kept: the page's own files, and the few drawings of her that visitors see
const squeezed = new Map();
function squeeze(data, how) {
  const k = how + crypto.createHash('sha1').update(data).digest('hex');
  if (!squeezed.has(k)) { if (squeezed.size > 120) squeezed.clear(); squeezed.set(k, how === 'br' ? zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 7 } }) : zlib.gzipSync(data)); }
  return squeezed.get(k);
}
// Any text answer: the page, a drawing. In the page, /page/v/ becomes /page/<this version>/.
function send(req, res, code, type, body, headers = {}) {
  let data = Buffer.isBuffer(body) ? body : Buffer.from(/^text\/html/.test(type) ? String(body).replaceAll('/page/v/', `/page/${version}/`) : String(body));
  const h = { 'content-type': type, 'x-content-type-options': 'nosniff', ...headers };
  if (isText(type) && data.length > 1000) {
    const takes = String(req.headers['accept-encoding'] || ''), how = /\bbr\b/.test(takes) ? 'br' : /\bgzip\b/.test(takes) ? 'gzip' : null; h.vary = 'accept-encoding';
    if (how) { data = squeeze(data, how); h['content-encoding'] = how; }
  }
  h['content-length'] = data.length; res.writeHead(code, h); res.end(req.method === 'HEAD' ? undefined : data);
}
// /page/<version>/<name>. True if it was answered here.
function serve(req, res, pathname) {
  const m = pathname.match(/^\/page\/([\w-]+)\/([\w.-]+)$/); if (!m) return false;
  const f = files.get(m[2]); if (!f || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return true; }
  const etag = `"${version}"`, cache = { etag, 'cache-control': m[1] === version ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, cache); res.end(); return true; }
  send(req, res, 200, f.type, f.data, cache); return true;
}
module.exports = { serve, send, version, names: () => [...files.keys()] };
