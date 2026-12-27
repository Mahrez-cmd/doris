// Small forms that each send in a different way, for proving that a held press lets nothing out. Served only by the
// test copy (DORIS_FIXTURES=1) at /held/NAME, never on the live page. /held/got lists everything that arrived.
'use strict';
const got = [];
const F = '<label>Your name <input id="n" name="name"></label><label>Email <input id="e" name="email" type="email"></label>';
const S = '/held/send', B = (js, more = '') => `<form onsubmit="return false">${F}<button type="button" onclick="${js}">Send</button></form>${more}`;
const PAGES = {
  // sent: the press tries to send, and it must be held. dead: nothing happens. open: a line she can't hold, so no press.
  native: ['sent', `<form method="post" action="${S}">${F}<button>Send</button></form>`],
  get: ['sent', `<form method="get" action="${S}">${F}<button>Send</button></form>`],
  newtab: ['sent', `<form method="post" action="${S}" target="_blank">${F}<button>Send</button></form>`],
  frame: ['sent', `<iframe name="q" title="answer"></iframe><form method="post" action="${S}" target="q">${F}<button>Send</button></form>`],
  fetch: ['sent', B(`fetch('${S}',{method:'POST',body:n.value+e.value}).catch(()=>{})`)],
  readfetch: ['sent', B(`fetch('${S}?name='+n.value).catch(()=>{})`)],
  xhr: ['sent', B(`var x=new XMLHttpRequest();x.open('PUT','${S}');x.send(n.value)`)],
  beacon: ['sent', B(`navigator.sendBeacon('${S}',n.value)`)],
  keepalive: ['sent', B(`fetch('${S}',{method:'POST',keepalive:true,body:n.value}).catch(()=>{})`)],
  picture: ['sent', B(`new Image().src='${S}?e='+encodeURIComponent(e.value)`)],
  scriptlink: ['sent', B(`var s=document.createElement('script');s.src='${S}?EMAIL='+encodeURIComponent(e.value)+'&c=done';document.head.append(s)`)],   // how some newsletter forms send
  jsnamed: ['sent', B(`var s=document.createElement('script');s.src='/held/send.js?EMAIL='+encodeURIComponent(e.value);document.head.append(s)`)],
  move: ['sent', B(`location.href='${S}?n='+n.value`)],
  worker: ['sent', B(`new Worker('/held/worker.js')`)],
  latesocket: ['sent', B(`var w=new WebSocket('ws://'+location.host+'/held/socket');w.onopen=()=>w.send(n.value)`)],
  latecode: ['sent', B(`var s=document.createElement('script');s.src='/held/part.js';document.head.append(s)`)],   // the sending part is only fetched when the button is pressed
  typing: ['sent', `<form method="post" action="${S}">${F}<button>Send</button></form><script>for(const i of document.querySelectorAll('input'))i.addEventListener('input',()=>fetch('${S}?typed',{method:'POST',body:i.value}).catch(()=>{}))</script>`],
  leaving: ['sent', `<form method="post" action="${S}">${F}<button>Send</button></form><script>for(const t of ['pagehide','beforeunload','visibilitychange'])addEventListener(t,()=>{navigator.sendBeacon('${S}?'+t,n.value);fetch('${S}?k'+t,{method:'POST',keepalive:true,body:n.value})})</script>`],
  dead: ['dead', B('sendBooking()')],
  silent: ['dead', B('void 0')],
  opensocket: ['open', `<form onsubmit="return false">${F}<button type="button" onclick="w.send(n.value)">Send</button></form><script>w=new WebSocket('ws://'+location.host+'/held/socket')</script>`],
  sharedworker: ['open', `<form onsubmit="return false">${F}<button type="button" onclick="w.port.postMessage(n.value)">Send</button></form><script>w=new SharedWorker('/held/shared.js')</script>`],
};
function handle(req, res) {
  const u = new URL(req.url, 'http://x'), p = u.pathname.slice('/held/'.length), send = (t, b) => { res.writeHead(200, { 'content-type': t, 'cache-control': 'no-store' }); res.end(b); };
  if (p === 'got') { send('application/json', JSON.stringify(got)); if (u.searchParams.has('clear')) got.length = 0; return; }
  if (p === 'send' || p === 'send.js') { req.resume(); got.push(`${req.method} ${u.search}`.trim()); return send('text/plain', 'ok'); }
  if (p === 'part.js') return send('text/javascript', `fetch('${S}',{method:'POST',body:document.getElementById('n').value}).catch(()=>{})`);
  if (p === 'worker.js') return send('text/javascript', `fetch('${S}',{method:'POST',body:'x'}).catch(()=>{})`);
  if (p === 'shared.js') return send('text/javascript', `onconnect=e=>{e.ports[0].onmessage=m=>fetch('${S}',{method:'POST',body:m.data})}`);
  if (!PAGES[p]) { res.writeHead(404); return res.end('not found'); }
  send('text/html; charset=utf-8', `<!doctype html><html lang="en"><meta charset="utf-8"><title>${p}</title><link rel="icon" href="data:,"><h1>A form</h1>${PAGES[p][1]}</html>`);
}
module.exports = { handle, PAGES };
