// Doris's knitting, drawn stitch by stitch on a canvas: one square for each thing she did, with a little picture in it.
// The scarf she knits while she tests, her week of mornings and her steps in the jumper shop all use it.
'use strict';
// Fourteen stitches across and down. x is the picture, o its second colour.
const ICON = {
  // her tries at a form
  normal: ['..............', '..............', '...........xx.', '..........xxx.', '.........xxx..', '........xxx...', '.xx....xxx....', '.xxx..xxx.....', '..xxxxxx......', '...xxxx.......', '....xx........', '..............', '..............', '..............'],
  empty: ['..............', '.xxxxxxxxxxxx.', '.x..........x.', '.x..........x.', '.xxxxxxxxxxxx.', '..............', '.xxxxxxxxxxxx.', '.x..........x.', '.x..........x.', '.xxxxxxxxxxxx.', '..............', '.oooooo.......', '.oooooo.......', '..............'],
  email: ['..............', '....xxxxxx....', '...xx....xx...', '..xx......xx..', '..x..xxx...x..', '.xx.xx.xx..xx.', '.xx.x...x..xx.', '.xx.x..xx..xx.', '.xx.xx.xx.xx..', '..x..xx.xxx...', '..xx..........', '...xx....x....', '....xxxxxx....', '..............'],
  long: ['..............', '..............', '..............', '..x........x..', '.xx........xx.', 'xxxxxxxxxxxxxx', 'xxxxxxxxxxxxxx', '.xx........xx.', '..x........x..', '..............', '.oo.oo.oo.oo..', '.oo.oo.oo.oo..', '..............', '..............'],
  accents: ['..............', '...oo....oo...', '...oo....oo...', '..............', '....xxxxxx....', '...xx....xx...', '..xx......xx..', '..xxxxxxxxxx..', '..xx..........', '..xx..........', '...xx....xx...', '....xxxxxx....', '..............', '..............'],
  twice: ['..............', '.xxxx.........', 'xx..xx........', '....xx..oo.oo.', '...xx...oo.oo.', '..xx.....ooo..', '.xx......ooo..', 'xxxxxx..oo.oo.', '........oo.oo.', '..............', '.xxxxxxxxxxxx.', '.xxxxxxxxxxxx.', '..............', '..............'],
  backforward: ['..............', '....x.........', '...xx.........', '..xxxxxxxxxx..', '.xxxxxxxxxxx..', '..xxxxxxxxxx..', '...xx.........', '....x...o.....', '........oo....', '.oooooooooo...', '.ooooooooooo..', '.oooooooooo...', '........oo....', '........o.....'],
  reload: ['..............', '....xxxxx..x..', '...xxxxxxx.xx.', '..xx.....xxxx.', '.xx.....xxxxx.', '.xx........x..', '.xx...........', '.xx........xx.', '.xx........xx.', '..xx......xx..', '...xxxxxxxx...', '....xxxxxx....', '..............', '..............'],
  look: ['..............', '..............', '..............', '....xxxxxx....', '..xxx....xxx..', '.xx..oooo..xx.', 'xx..oooooo..xx', 'xx..oooooo..xx', '.xx..oooo..xx.', '..xxx....xxx..', '....xxxxxx....', '..............', '..............', '..............'],
  // her mornings
  mended: ['..............', '..o........o..', '...oxxxxxxo...', '..xoxxxxxxox..', '..xxoxxxxoxx..', '..xxxoxxoxxx..', '..xxxxooxxxx..', '..xxxxooxxxx..', '..xxxoxxoxxx..', '..xxoxxxxoxx..', '..xoxxxxxxox..', '...oxxxxxxo...', '..o........o..', '..............'],
  moth: ['..............', '....x....x....', '.....x..x.....', '.xxx.x..x.xxx.', 'xxxxx.xx.xxxxx', 'xxooxxxxxxooxx', 'xxooxxxxxxooxx', 'xxxxxxxxxxxxxx', '.xxxx.xx.xxxx.', '..xxx.xx.xxx..', '.xxx..xx..xxx.', '.xx...xx...xx.', '......xx......', '..............'],
  down: ['..............', '.xxxxxxxxxxxx.', '.xoxox.....xx.', '.xxxxxxxxxxxx.', '.x..........x.', '.x..oo..oo..x.', '.x...oooo...x.', '.x....oo....x.', '.x...oooo...x.', '.x..oo..oo..x.', '.x..........x.', '.xxxxxxxxxxxx.', '..............', '..............'],
  away: ['..............', '....xxxxxx....', '..xxxxxxxxxx..', '..xxxxxxxxxx..', '.xxxxxxxxxxxx.', '.xx........xx.', '.xx........xx.', '.xx........xx.', '.xxxxxxxxxxxx.', '..xxxxxxxxxx..', '..xxxxxxxxxx..', '....xxxxxx....', '..............', '..............'],
  code: ['..............', '..............', '...xxxx.......', '..xx..xx......', '.xx....xx.....', '.xx....xxxxxx.', '.xx....xxxxxx.', '.xx....xx.x.x.', '..xx..xx..x.x.', '...xxxx.......', '..............', '...oo.oo.oo...', '...oo.oo.oo...', '..............'],
  fault: ['..............', '....xxxxxx....', '...xxoxxxxx...', '..xxoxxxxoxx..', '..xoxxxxoxxx..', '..oxxxxoxxxo..', '..xxxxoxxxox..', '..xxxoxxxoxx..', '...xoxxxoxx...', '....xxxxxx....', '.....x........', '......xx...x..', '........xxx...', '..............'],
  first: ['..............', '......xx......', '......xx......', '.....xxxx.....', '.....xxxx.....', '.xxxxxooxxxxx.', '..xxxooooxxx..', '...xxooooxx...', '....xxooxx....', '...xxxxxxxx...', '...xxxx.xxxx..', '..xxx....xxx..', '..x........x..', '..............'],
  letter: ['..............', '..............', '.xxxxxxxxxxxx.', '.xx........xx.', '.x.xx....xx.x.', '.x...xxxx...x.', '.x....oo....x.', '.x...oooo...x.', '.x....oo....x.', '.x..........x.', '.xxxxxxxxxxxx.', '..............', '..............', '..............'],
  // the jumper shop
  shop: ['..............', '.xxxxxxxxxxxx.', '.xoxoxoxoxoxo.', '.oxoxoxoxoxox.', '.xxxxxxxxxxxx.', '..x........x..', '..x.xxx.xx.x..', '..x.x.x.xx.x..', '..x.xxx.xx.x..', '..x.....xx.x..', '..x.....xx.x..', '..xxxxxxxxxx..', '..............', '..............'],
  jumper: ['..............', '....xx..xx....', '...xxxxxxxx...', '..xxxxxxxxxx..', '.xxxxxxxxxxxx.', '.xx.xoxoxo.xx.', '.xx.oxoxox.xx.', '.xx.xxxxxx.xx.', '.xx.xoxoxo.xx.', '....oxoxox....', '....xxxxxx....', '....xxxxxx....', '..............', '..............'],
  basket: ['..............', '....xxxxxx....', '...xx....xx...', '..xx......xx..', '..x........x..', '.xxxxxxxxxxxx.', '.xoxxoxxoxxox.', '.xxxxxxxxxxxx.', '..xoxxoxxoxx..', '..xxxxxxxxxx..', '...xoxxoxxx...', '...xxxxxxxx...', '..............', '..............'],
  van: ['..............', '..............', '..............', '.xxxxxxxx.....', '.xxxxxxxxxxx..', '.xxxxxxxx.xxx.', '.xxxxxxxx..xx.', '.xxxxxxxxxxxx.', '.xxxxxxxxxxxx.', '.xxooxxxxoox..', '...oo....oo...', '..............', '..............', '..............'],
  gift: ['..............', '...ooo..ooo...', '...o.oooo.o...', '....oooooo....', '.xxxxxooxxxxx.', '.xxxxxooxxxxx.', '..xxxxooxxxx..', '..xxxxooxxxx..', '..xxxxooxxxx..', '..xxxxooxxxx..', '..xxxxooxxxx..', '..xxxxooxxxx..', '..............', '..............'],
};
ICON.form = ICON.empty; ICON.well = ICON.normal;

const Wool = (() => {
  const C = { pink: '#FF4D97', gold: '#FFC22E', cream: '#FFF3E2', sprout: '#6FAE26', red: '#C9183A', ink: '#2B1036', purple: '#5A2A8C', teal: '#0FA3A3' }, INK = C.ink;
  const ACROSS = 14, LONG = 16;   // stitches across a square, and along it (fourteen for the picture, one at each edge)
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const dark = (c, t = .35) => mix(c, INK, t), light = (c, t = .35) => mix(c, '#FFFFFF', t);

  // one stitch: two fat strands that meet at a point. Each colour and size is drawn once and then stamped.
  const stamps = new Map();
  function stitch(color, w, h) {
    const k = color + w + '|' + h; if (stamps.has(k)) return stamps.get(k);
    if (stamps.size > 400) stamps.clear();   // resizing a window makes many sizes
    const s = document.createElement('canvas'); s.width = Math.ceil(w * 1.9); s.height = Math.ceil(h * 1.2);
    const x = s.getContext('2d'); x.translate(w * .2, h * .1);
    for (const upper of [true, false]) {
      x.save(); if (!upper) { x.translate(0, h); x.scale(1, -1); }
      const strand = () => { x.beginPath(); x.moveTo(-w * .08, h * .5); x.bezierCurveTo(w * .18, h * .02, w * .85, -h * .07, w * 1.42, h * .05); x.bezierCurveTo(w * 1.28, h * .34, w * .75, h * .5, -w * .08, h * .5); x.closePath(); };
      strand(); const g = x.createLinearGradient(w * .4, 0, w * .75, h * .5); g.addColorStop(0, light(color, .22)); g.addColorStop(.45, color); g.addColorStop(1, dark(color, .42)); x.fillStyle = g; x.fill();
      strand(); x.lineWidth = Math.max(.7, h * .045); x.strokeStyle = dark(color, .6); x.stroke(); x.restore();
    }
    stamps.set(k, s); return s;
  }
  function yarn(x, pts, color, w) {
    const path = () => { x.beginPath(); x.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) x.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); x.lineTo(...pts[pts.length - 1]); };
    x.save(); x.lineCap = x.lineJoin = 'round'; path(); x.lineWidth = w * 1.3; x.strokeStyle = dark(color, .7); x.stroke(); path(); x.lineWidth = w; x.strokeStyle = color; x.stroke();
    path(); x.setLineDash([w * .25, w * .4]); x.lineCap = 'butt'; x.lineWidth = w * .8; x.strokeStyle = dark(color, .28); x.globalAlpha = .6; x.stroke(); x.restore();
  }
  // squares: { icon, tone: 'fine' (green) | 'bad' (red) | 'odd' (purple) | 'open' (teal: not done yet) }
  const TONE = { fine: C.sprout, bad: C.red, odd: C.purple, open: C.teal };
  const colourOf = squares => (r, c) => {
    const q = squares[Math.floor(r / LONG)], i = r % LONG; if (!q) return C.pink;
    const back = TONE[q.tone] || C.teal; if (i === 0) return C.cream; if (i === LONG - 1) return c % 2 ? C.cream : back;
    const p = ICON[q.icon]?.[c]?.[i - 1]; return p === 'x' ? C.cream : p === 'o' ? C.gold : back;
  };
  // knitted: how many squares are done (2.5 is halfway through the third). With needles, a long scarf slides along so
  // that the needles stay in view. t: seconds, for the needles' movement; leave it at 0 for people who want less of it.
  function draw(canvas, squares, knitted, { t = 0, needles = true, at = null } = {}) {
    const W = canvas.clientWidth, H = canvas.clientHeight; if (!W || !H) return;
    const x = canvas.getContext('2d'); if (!x) return;
    const dpr = Math.min(2, devicePixelRatio || 1); if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const front = Math.max(0, knitted) * LONG * ACROSS, h = (H - (needles ? 46 : 12)) / ACROSS, w = h * .9, col = colourOf(squares);
    const full = Math.floor(front / ACROSS), part = Math.floor(front % ACROSS), down = full % 2 === 0, len = (full + 1) * w;
    const ox = !needles ? 0 : at ? at - len : Math.min(18, W * .74 - len), oy = needles ? 24 : 4, X = r => ox + r * w, Y = c => oy + c * h;
    const has = (r, c) => r < full || (r === full && (down ? c < part : c >= ACROSS - part)), sh = Math.max(1, Math.round(h * dpr)), sw = Math.max(1, Math.round(w * dpr));
    if (full > 0) { x.fillStyle = 'rgba(20,6,28,.35)'; x.fillRect(X(0), oy + 6, full * w + 4, ACROSS * h + 4); x.fillStyle = INK; x.fillRect(X(0), oy, full * w, ACROSS * h); }
    for (let r = Math.max(0, Math.floor(-ox / w) - 2); r <= Math.min(full, Math.ceil((W - ox) / w)); r++) for (let c = 0; c < ACROSS; c++) if (has(r, c)) { const s = stitch(col(r, c), sw, sh); x.drawImage(s, X(r) - w * .2, Y(c) - h * .1, s.width * w / sw, s.height * h / sh); }
    // a gold thread down the first edge: the knot her computer goes back to
    { const pts = []; for (let i = -1; i <= ACROSS * 2 + 1; i++) pts.push([X(0) + w * .4 + (i % 2 ? 1 : -1) * w * .3, oy + i * h / 2]); yarn(x, pts, C.gold, h * .3); }
    if (!needles) return;
    canvas.dataset.front = Math.round(X(full + 1));   // where the knitting has got to, for the page test
    const ex = X(full + 1) + w * .3, by = down ? Y(part) : Y(ACROSS - part), swing = Math.sin(t * 9) * .07;
    for (let c = 0; c < ACROSS; c++) { const r = has(full, c) ? full : full - 1; if (r < 0) continue; const e = X(r + 1); yarn(x, [[e - w * .2, Y(c + .16)], [e + w * .7, Y(c + .1)], [e + w, Y(c + .5)], [e + w * .7, Y(c + .9)], [e - w * .2, Y(c + .84)]], col(r, c), h * .28); }
    for (const [s, k] of [[-1, '#DCE4F2'], [1, C.gold]]) { x.save(); x.translate(ex, by); x.rotate(s * (.42 + swing)); x.beginPath(); x.roundRect(-3.5, s < 0 ? -H * .62 : -H * .3, 7, H * .92, 4); x.fillStyle = k; x.fill(); x.lineWidth = 2.5; x.strokeStyle = INK; x.stroke(); x.beginPath(); x.arc(0, s < 0 ? -H * .62 : H * .62, 7, 0, 7); x.fill(); x.stroke(); x.restore(); }
    // the wool runs on to a ball under her arm, or off the side of the screen
    if (at) { const R = h * 1.8, bx = ex + R * 1.5, by2 = H - R - 6, pts = []; for (let i = 0; i <= 16; i++) { const u = i / 16; pts.push([ex + u * (bx - R * .7 - ex), by + u * (by2 - by) + Math.sin(u * 3.1) * Math.min(14, H - 12 - Math.max(by, by2))]); } yarn(x, pts, C.pink, h * .36); x.save(); x.translate(bx, by2); x.rotate(-t * .25); x.beginPath(); x.arc(0, 0, R, 0, 7); x.fillStyle = C.pink; x.fill(); x.clip(); x.lineWidth = 2; x.strokeStyle = dark(C.pink, .45); for (const [px, py] of [[-R, -R], [R, -R * .4], [-R * .3, R * 1.1]]) for (let r = R * .5; r < R * 2.1; r += R * .3) { x.beginPath(); x.arc(px, py, r, 0, 7); x.stroke(); } x.restore(); x.beginPath(); x.arc(bx, by2, R, 0, 7); x.lineWidth = 2.5; x.strokeStyle = INK; x.stroke(); return; }
    const sag = Math.max(6, Math.min(H * .3, H - 16 - by)), pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push([ex + u * (W - ex + 60), by + Math.sin(u * 3.1) * sag + Math.sin(u * 7 - t * 4) * 6 * u]); } yarn(x, pts, C.pink, h * .36);
  }
  // a finished strip that fills its box's width: sets the box's height and keeps up when the box changes size
  function strip(canvas, squares, max = 230) {
    const week = canvas.closest('.week'); if (week) week.style.maxWidth = Math.ceil(squares.length * LONG * .9 * (max - 12) / ACROSS + 8) + 'px';   // no wider than its squares, so each day's name stands under its own
    const fit = () => { const w = canvas.clientWidth; if (!w) return; canvas.parentNode.style.height = Math.min(max, (w - 8) / squares.length / LONG / .9 * ACROSS + 12) + 'px'; draw(canvas, squares, squares.length, { needles: false }); };
    fit(); if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(canvas);
  }
  return { draw, strip };
})();
if (typeof module !== 'undefined') module.exports = { ICON };
