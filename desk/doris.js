// Doris, drawn as one SVG. Original art for Mahrez's Hack-mas entry.
// doris({ face:'unimpressed'|'stuck'|'thinking'|'happy', lights:0..3, crop:'full'|'bust', bg })
const INK = '#2B1036';
const C = {
  teal: '#0FA3A3', tealD: '#0B7F84', pink: '#FF4D97', gold: '#FFC22E', orange: '#FF7A1A', cream: '#FFF3E2', sprout: '#7DBB2C', sproutD: '#3F7F1E', sproutL: '#B7E05B', red: '#D7193F', purple: '#5A2A8C', ink: INK,
};
const COLS = 44, ROWS = 40, X0 = 188, Y0 = 512, CW = 424 / COLS, CH = 376 / ROWS;

function chart() {
  const g = Array.from({ length: ROWS }, () => Array(COLS).fill('teal'));
  const set = (r, c, k) => { if (r >= 0 && r < ROWS && c >= 0 && c < COLS) g[r][c] = k; };
  for (let c = 0; c < COLS; c++) {
    // yoke: triangles
    for (let r = 0; r < 6; r++) { const t = Math.abs((c % 8) - 3.5); g[r][c] = r > t + 1 ? 'pink' : 'gold'; }
    g[6][c] = 'cream'; g[7][c] = c % 2 ? 'red' : 'cream';
    // foot: zigzag, hearts, candy rows
    for (let r = 31; r < 35; r++) { const z = [0, 1, 2, 3, 3, 2, 1, 0][c % 8]; g[r][c] = (r - 31) === z || (r - 31) === z + 1 ? 'orange' : 'purple'; }
    g[30][c] = 'cream'; g[35][c] = 'cream';
    g[36][c] = (c >> 1) % 2 ? 'pink' : 'gold'; g[37][c] = (c >> 1) % 2 ? 'pink' : 'gold';
    g[38][c] = 'red'; g[39][c] = 'red';
  }
  // flecks on the teal ground
  for (let r = 9; r < 30; r += 4) for (let c = (r % 8 === 1 ? 2 : 5); c < COLS; c += 6) set(r, c, 'cream');
  // the sprout in a Santa hat
  const cx = 21.5, cy = 22, R = 8.4;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const dx = c - cx, dy = (r - cy) * 0.97, d = Math.hypot(dx, dy);
    if (d < R) { let k = 'sprout'; if (Math.abs(dx) < 0.6 || Math.abs(Math.abs(dx) - (0.42 * (dy + 9))) < 0.55) k = 'sproutL'; if (d > R - 1.2) k = 'ink'; g[r][c] = k; }
  }
  // hat
  for (let i = 0; i < 4; i++) for (let c = Math.ceil(16 + i * 1.8); c <= Math.floor(27 - i * 1.0); c++) set(14 - i, c, 'red');
  for (let c = 14; c <= 29; c++) { set(15, c, 'cream'); set(16, c, 'cream'); }
  for (const [r, c] of [[11, 25], [11, 26], [12, 26], [12, 27], [11, 27], [12, 25]]) set(r, c, 'cream');
  // eyes and a cross mouth
  for (const e of [17, 24]) { for (let r = 19; r < 22; r++) for (let c = e; c < e + 3; c++) set(r, c, 'cream'); set(20, e + 1, 'ink'); set(21, e + 1, 'ink'); }
  for (const [r, c] of [[17, 16], [18, 17], [18, 18], [18, 19], [17, 27], [18, 26], [18, 25], [18, 24]]) set(r, c, 'ink');
  for (const [r, c] of [[26, 18], [25, 19], [25, 20], [25, 21], [25, 22], [25, 23], [25, 24], [26, 25]]) set(r, c, 'ink');
  return g;
}
const f = n => +n.toFixed(1);
// one knit stitch: two leaning leaves that meet in a V
function stitch(x, y, w, h) {
  const m = x + w / 2, o = h * 0.42;
  return `M${f(x + w * .06)} ${f(y - o * .5)}Q${f(x + w * .52)} ${f(y + o * .1)} ${f(m)} ${f(y + h)}Q${f(x - w * .02)} ${f(y + h * .72)} ${f(x + w * .06)} ${f(y - o * .5)}Z`
    + `M${f(x + w * .94)} ${f(y - o * .5)}Q${f(x + w * .48)} ${f(y + o * .1)} ${f(m)} ${f(y + h)}Q${f(x + w * 1.02)} ${f(y + h * .72)} ${f(x + w * .94)} ${f(y - o * .5)}Z`;
}
function torsoKnit() {
  const g = chart(), by = {};
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) (by[g[r][c]] ??= []).push(stitch(X0 + c * CW, Y0 + r * CH, CW, CH * 1.12));
  return `<rect x="${X0 - 4}" y="${Y0 - 6}" width="432" height="392" fill="#2B1036" opacity=".55"/>` + Object.entries(by).map(([k, d]) => `<path fill="${C[k]}" d="${d.join('')}"/>`).join('');
}
function sleeveKnit(id) {
  // stripes along the sleeve, as a pattern cell of 4 stitches x 12 rows
  const w = 10, h = 9.4, rows = ['pink', 'pink', 'pink', 'gold', 'gold', 'pink', 'pink', 'pink', 'teal', 'teal'], by = {};
  rows.forEach((k, r) => { for (let c = 0; c < 2; c++) (by[k] ??= []).push(stitch(c * w, r * h, w, h * 1.12)); });
  // repeat last row on top so the seam closes
  for (let c = 0; c < 2; c++) by.teal.push(stitch(c * w, -h, w, h * 1.12));
  return `<pattern id="${id}" width="20" height="${rows.length * h}" patternUnits="userSpaceOnUse" patternTransform="rotate(${id === 'sl' ? 38 : -38})"><rect width="20" height="${rows.length * h}" fill="#6d1c56"/>${Object.entries(by).map(([k, d]) => `<path fill="${C[k]}" d="${d.join('')}"/>`).join('')}</pattern>`;
}
const S = (w = 9) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

const FACES = {
  unimpressed: { lid: 0.46, px: 6, py: 4, brows: ['M292 268Q330 246 372 264', 'M428 282Q470 276 508 288'], mouth: `<path d="M364 440Q402 424 438 444" fill="none" ${S(10)}/>` },
  thinking: { lid: 0.2, px: 12, py: -14, brows: ['M292 256Q330 234 372 250', 'M428 268Q468 248 508 264'], mouth: `<path d="M380 436Q406 426 426 434" fill="none" ${S(10)}/>` },
  stuck: { lid: 0.3, px: 0, py: 6, brows: ['M294 250Q336 262 376 288', 'M424 288Q464 262 506 250'], mouth: `<path d="M356 450Q400 408 444 450" fill="none" ${S(11)}/>` },
  happy: { lid: 0, px: 0, py: 0, brows: ['M292 250Q332 220 374 246', 'M426 246Q468 220 508 250'], mouth: `<path d="M344 410Q400 432 456 410Q450 470 400 472Q350 470 344 410Z" fill="#7A1030" ${S(8)}/><path d="M352 415Q400 432 448 415L444 430Q400 446 356 430Z" fill="#fff"/><path d="M372 462Q400 440 428 462Q400 474 372 462Z" fill="${C.pink}"/>` },
};
function eye(cx, cy, F) {
  const r = 46, lid = cy - r + 2 * r * F.lid;
  if (F === FACES.happy) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/><path d="M${cx - 26} ${cy + 10}Q${cx} ${cy - 30} ${cx + 26} ${cy + 10}" fill="none" ${S(12)}/>`;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/><circle cx="${cx + F.px}" cy="${cy + F.py}" r="19" fill="${INK}"/><circle cx="${cx + F.px + 7}" cy="${cy + F.py - 7}" r="6" fill="#fff"/>`
    + `<clipPath id="e${cx}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><g clip-path="url(#e${cx})"><rect x="${cx - 60}" y="${cy - 80}" width="120" height="${f(lid - cy + 80)}" fill="#B86FA8"/><path d="M${cx - 60} ${f(lid)}H${cx + 60}" ${S(9)}/></g>`;
}
function doris({ face = 'unimpressed', lights = 0, crop = 'full', bg = null, id = '' } = {}) {
  const F = FACES[face], skin = '#F8CDB0', skinD = '#E3A584', grey = '#CFC3DD', pud = '#5B2D1C';
  const torso = 'M262 520Q400 556 538 520Q584 530 592 580L612 880Q400 912 188 880L208 580Q216 530 262 520Z';
  const sl = 'M250 522Q196 526 170 580L92 724Q78 760 108 784L196 850Q226 862 236 826Q240 806 220 794L176 754L236 640Z';
  const sr = 'M550 522Q604 526 630 580L708 724Q722 760 692 784L604 850Q574 862 564 826Q560 806 580 794L624 754L564 640Z';
  const bulbs = [[228, 594], [280, 612], [340, 624], [460, 624], [520, 612], [572, 594]];
  const bc = [C.gold, C.pink, '#5CE1E6', C.sproutL, C.red, C.gold];
  const box = crop === 'bust' ? '120 -50 560 560' : '40 -50 720 1220';
  const raisins = [[262, 176], [330, 214], [300, 128], [470, 206], [536, 168], [512, 236], [404, 226], [258, 232]];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">
<defs>${sleeveKnit('sl')}${sleeveKnit('sr')}<clipPath id="t"><path d="${torso}"/></clipPath>
<radialGradient id="gl"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="#FFF1A8" stop-opacity=".6"/><stop offset="1" stop-color="#FFF1A8" stop-opacity="0"/></radialGradient></defs>
${bg ? `<rect x="-100" y="-100" width="1000" height="1400" fill="${bg}"/>` : ''}
<g id="legs"><path d="M282 940L290 1086H352L366 940Z" fill="${C.sprout}" ${S()}/><path d="M518 940L510 1086H448L434 940Z" fill="${C.sprout}" ${S()}/>
<path d="M285 990H362M288 1036H356M437 990H514M444 1036H511" stroke="#fff" stroke-width="16"/>
<path d="M282 940L290 1086H352L366 940M518 940L510 1086H448L434 940" fill="none" ${S()}/>
<path d="M280 1076H360V1112Q362 1150 320 1150H244Q220 1150 226 1124Q236 1096 280 1096Z" fill="${C.red}" ${S()}/><path d="M520 1076H440V1112Q438 1150 480 1150H556Q580 1150 574 1124Q564 1096 520 1096Z" fill="${C.red}" ${S()}/>
<circle cx="238" cy="1120" r="17" fill="${C.gold}" ${S(7)}/><circle cx="562" cy="1120" r="17" fill="${C.gold}" ${S(7)}/></g>
<path id="skirt" d="M222 870H578L604 968Q400 1004 196 968Z" fill="${C.purple}" ${S()}/><path d="M212 922Q400 954 590 922" fill="none" stroke="${C.gold}" stroke-width="10"/>
<path d="${sl}" fill="url(#sl)" ${S()}/><path d="${sr}" fill="url(#sr)" ${S()}/>
<circle cx="226" cy="838" r="31" fill="${skin}" ${S()}/><circle cx="574" cy="838" r="31" fill="${skin}" ${S()}/>
<g id="jumper"><g clip-path="url(#t)">${torsoKnit()}</g><path d="${torso}" fill="none" ${S(10)}/></g>
<path d="M340 450H460V540Q400 566 340 540Z" fill="${skinD}" ${S()}/>
<path d="M314 494Q400 530 486 494L498 548Q400 592 302 548Z" fill="${C.pink}" ${S()}/><path d="M338 508L332 562M366 516L362 572M400 519V577M434 516L438 572M462 508L468 562" ${S(6)}/>
<g id="lights"><path d="M214 560Q250 596 300 598T400 610T500 598T586 560" fill="none" stroke="#123B2A" stroke-width="7"/>
${bulbs.map(([x, y], i) => { const on = (i + lights) % 3 === 0; return `${on ? `<circle cx="${x}" cy="${y + 8}" r="50" fill="url(#gl)"/>` : ''}<rect x="${x - 7}" y="${y - 20}" width="14" height="14" rx="3" fill="#123B2A"/><path d="M${x} ${y + 32}C${x - 26} ${y + 10} ${x - 14} ${y - 10} ${x} ${y - 10}S${x + 26} ${y + 10} ${x} ${y + 32}Z" fill="${bc[i]}" ${S(6)}/>`; }).join('')}</g>
<g id="head">
${[[252, 288, 34], [232, 338, 32], [248, 388, 30], [548, 288, 34], [568, 338, 32], [552, 388, 30]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${grey}" ${S()}/><path d="M${x - 12} ${y + 6}Q${x} ${y - 16} ${x + 12} ${y + 2}" fill="none" ${S(6)}/>`).join('')}
<circle cx="266" cy="362" r="20" fill="${skin}" ${S()}/><circle cx="534" cy="362" r="20" fill="${skin}" ${S()}/>
<path d="M270 300Q262 486 400 490Q538 486 530 300Q520 190 400 190Q280 190 270 300Z" fill="${skin}" ${S()}/>
<circle cx="262" cy="416" r="20" fill="${C.gold}" ${S(7)}/><path d="M262 384V394" ${S(6)}/><circle cx="538" cy="416" r="20" fill="${C.gold}" ${S(7)}/><path d="M538 384V394" ${S(6)}/>
<circle cx="316" cy="410" r="26" fill="${C.pink}" opacity=".38"/><circle cx="484" cy="410" r="26" fill="${C.pink}" opacity=".38"/>
<g transform="translate(0 -28)"><path d="M214 218Q196 60 400 44Q604 60 586 218Q584 262 536 262Q520 244 494 258Q470 272 446 254Q424 240 400 256Q376 272 352 254Q328 240 304 258Q280 272 264 262Q216 262 214 218Z" fill="${pud}" ${S()}/>
${raisins.map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="9" fill="#2A120B" transform="rotate(${i * 40} ${x} ${y})"/>`).join('')}
<path d="M236 122Q270 48 400 44Q530 48 564 122Q576 156 548 160Q526 162 520 138Q510 120 496 136Q490 196 462 192Q440 188 444 152Q436 128 420 146Q414 172 394 170Q372 166 376 142Q362 122 346 146Q344 206 314 204Q290 200 296 156Q288 128 272 148Q256 166 240 154Q228 142 236 122Z" fill="#FFFDF8" ${S()}/>
<path d="M286 96Q330 66 380 64" fill="none" stroke="#E7D6EA" stroke-width="9" stroke-linecap="round"/>
<path d="M392 52Q330 60 296 8Q322 14 328 -4Q350 8 362 -8Q394 10 392 52Z" fill="#1C8C47" ${S(8)}/><path d="M408 52Q470 60 504 8Q478 14 472 -4Q450 8 438 -8Q406 10 408 52Z" fill="#1C8C47" ${S(8)}/>
<circle cx="382" cy="46" r="17" fill="${C.red}" ${S(7)}/><circle cx="418" cy="46" r="17" fill="${C.red}" ${S(7)}/><circle cx="400" cy="22" r="17" fill="${C.red}" ${S(7)}/></g>
${eye(334, 338, F)}${eye(466, 338, F)}
<circle cx="334" cy="338" r="50" fill="none" stroke="${INK}" stroke-width="22"/><circle cx="466" cy="338" r="50" fill="none" stroke="${INK}" stroke-width="22"/><circle cx="334" cy="338" r="50" fill="none" stroke="${C.gold}" stroke-width="9"/><circle cx="466" cy="338" r="50" fill="none" stroke="${C.gold}" stroke-width="9"/>
<path d="M380 326Q400 314 420 326" fill="none" stroke="${INK}" stroke-width="20"/><path d="M382 326Q400 315 418 326" fill="none" stroke="${C.gold}" stroke-width="8"/>
<path d="M386 366Q372 398 400 400Q428 398 414 366" fill="${skin}" ${S(8)}/>
${F.brows.map(b => `<path d="${b}" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/>`).join('')}
${F.mouth}
</g></svg>`;
}
module.exports = { doris, C, INK, chart, stitch };
