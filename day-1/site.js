// A tiny two-page test shop. The shop itself remembers NOTHING about visitors:
// the login is a signed cookie and the basket sits in the browser. So if a visitor
// comes back logged in with a basket, that came from her browser, not from the shop.
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const PORT = process.env.SHOP_PORT || 4173;
const DATA = process.env.DORIS_DATA || path.join(__dirname, 'data');
fs.mkdirSync(DATA, { recursive: true });
const keyFile = path.join(DATA, 'shop-signing-value');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const KEY = fs.readFileSync(keyFile, 'utf8');
const sign = n => crypto.createHmac('sha256', KEY).update(n).digest('hex').slice(0, 24);
const cookies = r => Object.fromEntries((r.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
const who = r => { const [n, s] = (cookies(r).shop_login || '').split('.'); return n && s === sign(n) ? n : null; };
const page = (title, body) => `<!doctype html><meta charset=utf-8><title>${title}</title><style>body{font:18px system-ui;margin:40px;max-width:640px}button,input{font:inherit;padding:6px 12px}</style>${body}`;
const basketJs = `const get=()=>JSON.parse(localStorage.getItem('basket')||'[]');const put=b=>{localStorage.setItem('basket',JSON.stringify(b));show()};
const show=()=>{const e=document.getElementById('basket');if(e)e.textContent=get().length?get().join(', '):'empty'};show();`;
http.createServer((req, res) => {
  const name = who(req), url = new URL(req.url, 'http://x');
  const html = b => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(b); };
  if (req.method === 'POST') {
    let d = ''; req.on('data', c => d += c).on('end', () => {
      const h = { location: '/' };
      if (url.pathname === '/login') {
        const n = (new URLSearchParams(d).get('name') || 'guest').replace(/[^a-z]/gi, '');
        h['set-cookie'] = [`shop_login=${n}.${sign(n)}; Max-Age=2592000; Path=/; HttpOnly`, `short_visit=${Date.now()}; Path=/`]; // second one is meant to die with the browser
      }
      if (url.pathname === '/logout') h['set-cookie'] = ['shop_login=; Max-Age=0; Path=/', 'short_visit=; Max-Age=0; Path=/'];
      res.writeHead(303, h); res.end();
    }); return;
  }
  if (url.pathname === '/health') return html('ok');
  if (!name) return html(page('Log in', `<h1>Test shop</h1><p id=who>not logged in</p><form method=post action=/login><input name=name placeholder="Your name"><button id=login>Log in</button></form>`));
  const out = `<p id=who>${name}</p><form method=post action=/logout><button id=logout>Log out</button></form>`;
  if (url.pathname === '/basket') return html(page('Basket', `<h1>Basket</h1>${out}<p>In your basket: <b id=basket></b></p><p>Gift note: <i id=note></i></p><button id=clear>Empty basket</button><script>${basketJs}
document.getElementById('clear').onclick=()=>put([]);document.getElementById('note').textContent=new URLSearchParams(location.search).get('note')||'none'</script>`));
  html(page('Shop', `<h1>Test shop</h1>${out}<p>Green jumper with a reindeer <button id=add>Add to basket</button></p><p>In your basket: <b id=basket></b></p>
<form action=/basket><input id=note name=note placeholder="Gift note"><button id=go>Go to basket</button></form><script>${basketJs}
document.getElementById('add').onclick=()=>{put([...get(),'Green jumper']);sessionStorage.setItem('tab_only','yes')}</script>`));
}).listen(PORT, () => console.log('shop on', PORT));
