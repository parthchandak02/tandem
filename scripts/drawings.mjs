// Draws the day pictures as vintage travel posters (Parth, 16 Dec 2026: picked style A of five in
// https://claude.ai/artifact/1tJuMXDAL1CKnk6TNtn4Uh). Flat shapes with no outlines, a sun with rays,
// a printed grain, and a dark foreground along the bottom, where the app prints the day's place in
// poster capitals. Every scene shares one palette, so they read as a set.
// Run: node scripts/drawings.mjs  (writes web/drawings/<name>.<VERSION>.svg and a still copy,
// <name>.<VERSION>.still.svg, for days out of view and for people who ask for less motion). A day can
// also point at its own image (the Days "Drawing" column), so a picture made elsewhere can replace any
// of these.
//
// Kept cheap for phones (17 Dec 2026): a moving part makes the browser repaint the whole picture every
// frame, so the paper grain is a small baked tile instead of a live feTurbulence filter, the sun's rays
// stand still, and things that twinkle together move as one group. Change VERSION whenever the
// pictures change: phones keep old images cached by name.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const VERSION = 'v2'

const W = 600, H = 240
const C = {
  navy: '#1f3a4d', navy2: '#16303f', teal: '#2f7f86', sea: '#3a9aa3', sea2: '#2b6f7c', foam: '#d9efe9',
  coral: '#e2704f', coral2: '#c9563a', cream: '#f6ead2', sand: '#f2c46d', gold: '#e9a94a',
  mauve: '#8f6b8f', mauve2: '#755777', blue: '#6f7fa6', blue2: '#53628a', blue3: '#3f4d72',
  green: '#2e5f4f', green2: '#1f4a3c', green3: '#163a2f', olive: '#6f8f4f', olive2: '#56763c',
  rock: '#a7654a', rock2: '#7d4b38', rock3: '#5e3a2d', night: '#1c2c44', night2: '#2c4a66', star: '#f6e7b2',
}
const cos = Math.cos, sin = Math.sin

// ---- the grain, baked -----------------------------------------------------------------------------
// The feTurbulence reference code from the SVG 1.1 spec (section 15.22), stitched so the tile repeats
// without a seam. Returns the alpha channel (0 to 1) of fractal noise for a T by T tile, sampled at
// pixel centres in user units.
function turbulenceTile(T, freq, octaves, seed) {
  const BSize = 0x100, BM = 0xff, PerlinN = 0x1000, RAND_m = 2147483647, RAND_a = 16807, RAND_q = 127773, RAND_r = 2836
  const lattice = new Int32Array(BSize + BSize + 2)
  const grad = Array.from({ length: 4 }, () => Array.from({ length: BSize + BSize + 2 }, () => [0, 0]))
  const random = (l) => { let r = RAND_a * (l % RAND_q) - RAND_r * Math.trunc(l / RAND_q); if (r <= 0) r += RAND_m; return r }
  let l = seed <= 0 ? -(seed % (RAND_m - 1)) + 1 : Math.min(seed, RAND_m - 1)
  let i, j, k
  for (k = 0; k < 4; k++) {
    for (i = 0; i < BSize; i++) {
      lattice[i] = i
      for (j = 0; j < 2; j++) grad[k][i][j] = (((l = random(l)) % (BSize + BSize)) - BSize) / BSize
      const s = Math.hypot(grad[k][i][0], grad[k][i][1])
      grad[k][i][0] /= s; grad[k][i][1] /= s
    }
  }
  while (--i) { k = lattice[i]; lattice[i] = lattice[(j = (l = random(l)) % BSize)]; lattice[j] = k }
  for (i = 0; i < BSize + 2; i++) {
    lattice[BSize + i] = lattice[i]
    for (k = 0; k < 4; k++) for (j = 0; j < 2; j++) grad[k][BSize + i][j] = grad[k][i][j]
  }
  const sCurve = (t) => t * t * (3 - 2 * t), lerp = (t, a, b) => a + t * (b - a)
  const noise2 = (ch, vx, vy, st) => {
    let t = vx + PerlinN, bx0 = Math.trunc(t) & BM, bx1 = (bx0 + 1) & BM; const rx0 = t - Math.trunc(t), rx1 = rx0 - 1
    t = vy + PerlinN; let by0 = Math.trunc(t) & BM, by1 = (by0 + 1) & BM; const ry0 = t - Math.trunc(t), ry1 = ry0 - 1
    if (bx0 >= st.wrapX) bx0 -= st.w
    if (bx1 >= st.wrapX) bx1 -= st.w
    if (by0 >= st.wrapY) by0 -= st.h
    if (by1 >= st.wrapY) by1 -= st.h
    bx0 &= BM; bx1 &= BM; by0 &= BM; by1 &= BM
    const a0 = lattice[bx0], a1 = lattice[bx1]
    const b00 = lattice[a0 + by0], b10 = lattice[a1 + by0], b01 = lattice[a0 + by1], b11 = lattice[a1 + by1]
    const sx = sCurve(rx0), sy = sCurve(ry0), g = grad[ch]
    const a = lerp(sx, rx0 * g[b00][0] + ry0 * g[b00][1], rx1 * g[b10][0] + ry0 * g[b10][1])
    const b = lerp(sx, rx0 * g[b01][0] + ry1 * g[b01][1], rx1 * g[b11][0] + ry1 * g[b11][1])
    return lerp(sy, a, b)
  }
  // Stitching nudges the frequency so a whole number of lattice cells fits the tile.
  const lo = Math.floor(T * freq) / T, hi = Math.ceil(T * freq) / T
  const f = freq / lo < hi / freq ? lo : hi
  const out = new Float64Array(T * T)
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const st = { w: Math.trunc(T * f + 0.5), h: Math.trunc(T * f + 0.5) }
    st.wrapX = PerlinN + st.w; st.wrapY = PerlinN + st.h
    let vx = (x + 0.5) * f, vy = (y + 0.5) * f, ratio = 1, sum = 0
    for (let o = 0; o < octaves; o++) {
      sum += noise2(3, vx, vy, st) / ratio
      vx *= 2; vy *= 2; ratio *= 2
      st.w *= 2; st.wrapX = 2 * st.wrapX - PerlinN; st.h *= 2; st.wrapY = 2 * st.wrapY - PerlinN
    }
    out[y * T + x] = Math.min(1, Math.max(0, (sum + 1) / 2))
  }
  return out
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

// ---- parts ----------------------------------------------------------------------------------------
let uid = 0
const sky = (kind = 'day') => {
  const id = `sky${uid++}`
  const [a, b] = kind === 'night' ? [C.night, C.night2] : kind === 'dusk' ? ['#e07a5a', C.sand] : kind === 'pale' ? ['#f3c98a', C.cream] : ['#f0a35e', C.sand]
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".85" stop-color="${b}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${id})"/>`
}
// The rays stand still: turning them, however slowly, repaints the whole picture every frame.
const rays = (x, y, n = 26, o = 0.13) => `<path opacity="${o}" fill="#fff" d="` +
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return `M${x},${y} L${(x + 900 * cos(a)).toFixed(1)},${(y + 900 * sin(a)).toFixed(1)} L${(x + 900 * cos(a + 0.1)).toFixed(1)},${(y + 900 * sin(a + 0.1)).toFixed(1)}Z` }).join('') + `"/>`
const sun = (x, y, r = 34, c = C.cream) => rays(x, y) + `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const moon = (x, y) => `<circle cx="${x}" cy="${y}" r="20" fill="${C.star}"/><circle cx="${x + 9}" cy="${y - 6}" r="17" fill="${C.night}"/>`
const p = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`
// A peak with a snow cap, its shadow side darker.
const peak = (x0, x1, tx, ty, light, dark, cap = true) => {
  const capY = ty + (H - ty) * 0.24
  const l = tx - (tx - x0) * 0.24, r = tx + (x1 - tx) * 0.24
  return p(`M${x0},${H} L${tx},${ty} L${x1},${H}Z`, light) + p(`M${tx},${ty} L${x1},${H} L${tx + (x1 - tx) * 0.35},${H}Z`, dark) +
    (cap ? p(`M${l},${capY} L${tx},${ty} L${r},${capY} L${r - 8},${capY - 3} L${tx + 6},${capY + 7} L${tx - 4},${capY - 1} L${l + 8},${capY + 6}Z`, C.cream) : '')
}
const pine = (x, y, s = 1, c = C.green3) => p(`M${x},${y - 46 * s} L${x + 13 * s},${y - 14 * s} L${x + 7 * s},${y - 14 * s} L${x + 17 * s},${y} L${x - 17 * s},${y} L${x - 7 * s},${y - 14 * s} L${x - 13 * s},${y - 14 * s}Z`, c)
const pines = (list, c) => list.map(([x, y, s]) => pine(x, y, s, c)).join('')
const streaks = (list, c = C.foam, o = 0.7) => `<g class="lap" fill="${c}" opacity="${o}">` + list.map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="3" rx="1.5"/>`).join('') + `</g>`
const fall = (x, y0, y1, w = 40) => p(`M${x},${y0} h${w} l6,${y1 - y0} h-${w + 12}z`, C.cream) +
  `<g class="flow" fill="none" stroke="${C.foam}" stroke-width="4" stroke-linecap="round" stroke-dasharray="14 10"><path d="M${x + 10},${y0} V${y1}"/><path d="M${x + w / 2},${y0 + 6} V${y1}"/><path d="M${x + w - 8},${y0} V${y1}"/></g>` +
  p(`M${x - 26},${y1 + 4} q20,-14 ${w / 2 + 26},-8 q${w / 2 + 26},-6 ${w / 2 + 26},8z`, C.cream, ' opacity=".9"')
// People, as two little poster figures.
const figure = (x, y, c = C.navy, s = 1) => `<circle cx="${x}" cy="${y - 22 * s}" r="${5 * s}" fill="${c}"/>` + p(`M${x - 6 * s},${y - 15 * s} h${12 * s} l${2 * s},${15 * s} h-${16 * s}z`, c)
const kayak = (x, y, two = true) => `<g class="bob">` + (two ? figure(x - 14, y - 2, C.navy, .8) + figure(x + 12, y - 2, C.coral2, .8) : figure(x, y - 2, C.navy, .8)) +
  `<path d="M${x - 34},${y - 18} L${x + 34},${y - 2}" stroke="${C.navy}" stroke-width="3" stroke-linecap="round"/>` + p(`M${x - 44},${y - 2} q44,14 88,0 q-8,-4 -16,-4 h-56 q-8,0 -16,4z`, C.coral) + `</g>`
const dolphin = (x, y, s = 1, c = C.coral, cls = 'leap') => `<g class="${cls}"><g transform="translate(${x},${y}) scale(${s})">` +
  p('M-70,30 C-40,-34 70,-46 112,12 C80,-6 38,-8 6,12 C-10,24 -40,32 -70,30Z', c) + p('M10,-18 L26,-46 L38,-14Z', c) + p('M-66,26 L-96,12 L-84,34 L-102,50Z', c) + `</g></g>`
// Lights that twinkle in step (every third one shares a beat) move as one group per beat, so a sky
// of them is three moving parts, not dozens.
const together = (list, draw) => [0, 1, 2].map((t) => `<g class="twinkle t${t}">` + list.map((v, i) => (i % 3 === t ? draw(v, i) : '')).join('') + `</g>`).join('')
const birds = (pts, c = C.navy) => pts.map(([x, y]) => `<path d="M${x - 8},${y} q4,-6 8,0 q4,-6 8,0" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`).join('')
// The dark band along the bottom that carries the place name.
const ground = (c = C.navy, d = `M0,206 Q150,196 300,204 T600,200 V240 H0Z`) => p(d, c)
// The printed grain: the same noise the old live filter made (feTurbulence fractalNoise, base
// frequency .85, 2 octaves, seed 3, its alpha at 60%, laid on at 26%), worked out here once by the
// SVG spec's own algorithm on a seamless 60-unit tile and baked into a tiny PNG the picture repeats.
const grain = (() => {
  const T = 60, LEVELS = 16
  const alpha = turbulenceTile(T, 0.85, 2, 3)
  const px = Buffer.alloc(T * (T / 2 + 1))
  for (let y = 0; y < T; y++) {
    px[y * (T / 2 + 1)] = 0
    for (let x = 0; x < T; x += 2) {
      const q = (v) => Math.min(LEVELS - 1, Math.round(v * 0.6 * (LEVELS - 1)))
      px[y * (T / 2 + 1) + 1 + x / 2] = (q(alpha[y * T + x]) << 4) | q(alpha[y * T + x + 1])
    }
  }
  // A 4-bit palette PNG: 16 shades of ink, from clear to 60% black.
  const plte = Buffer.alloc(LEVELS * 3), trns = Buffer.from(Array.from({ length: LEVELS }, (_, i) => Math.round((i / (LEVELS - 1)) * 255)))
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(T, 0); ihdr.writeUInt32BE(T, 4); ihdr[8] = 4; ihdr[9] = 3
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('tRNS', trns),
    chunk('IDAT', zlib.deflateSync(px, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
  return `<defs><pattern id="grain" width="${T}" height="${T}" patternUnits="userSpaceOnUse"><image width="${T}" height="${T}" href="data:image/png;base64,${png.toString('base64')}"/></pattern></defs>` +
    `<rect width="${W}" height="${H}" fill="url(#grain)" opacity=".26"/>`
})()

// ---- scenes ---------------------------------------------------------------------------------------
const scenes = {
  // Day 0: the long flight south, over the clouds at dusk.
  plane: () => sky('dusk') + sun(430, 150, 42) +
    p('M0,176 q70,-26 140,-8 q60,-30 130,-6 q80,-28 160,-2 q90,-22 170,-6 V240 H0Z', C.cream, ' opacity=".9"') +
    p('M0,200 q90,-18 180,-2 q110,-22 220,0 q100,-16 200,-4 V240 H0Z', '#f3dcc0') +
    `<g class="fly"><g transform="translate(250,86) rotate(-12)">` + p('M-80,0 q0,-14 20,-14 h104 q30,0 46,12 q4,6 -4,8 q-14,6 -42,6 h-104 q-20,0 -20,-12z', C.cream) +
    p('M-6,4 l-32,40 h20 l46,-40z', C.coral) + p('M-60,-12 l-20,-28 h16 l28,28z', C.coral) + `<g fill="${C.sea2}">${[-40, -24, -8, 8, 24].map((x) => `<circle cx="${x}" cy="-4" r="3"/>`).join('')}</g></g></g>` +
    `<path d="M40,168 Q120,110 190,104" fill="none" stroke="${C.cream}" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/>` + birds([[500, 70], [522, 58]]) +
    ground('#c98c6a', 'M0,214 q150,-10 300,0 t300,0 V240 H0Z'),

  // Day 1: land, pick up the car, drive the coast road to the seals.
  'coast-road': () => sky() + sun(480, 64) +
    peak(260, 560, 410, 40, C.mauve, C.mauve2) + peak(420, 680, 560, 70, C.blue, C.blue2) +
    p(`M0,120 Q120,96 220,118 L250,${H} H0Z`, C.olive) +
    p(`M0,150 H${W} V${H} H0Z`, C.sea) + streaks([[320, 168, 70], [430, 186, 90], [300, 200, 50]]) +
    p('M0,150 Q90,138 150,156 Q200,176 220,240 H0Z', C.olive2) +
    `<path d="M-10,152 Q80,140 130,162 T210,240" fill="none" stroke="${C.cream}" stroke-width="12"/>` +
    `<g class="bob"><g transform="translate(92,150)">` + p('M-26,0 v-10 q0,-4 4,-5 l6,-2 l8,-9 q3,-3 7,-3 h16 q4,0 6,3 l7,9 l6,2 q4,1 4,5 v10z', C.coral) + `<circle cx="-14" cy="1" r="5" fill="${C.navy}"/><circle cx="16" cy="1" r="5" fill="${C.navy}"/></g></g>` +
    p('M440,214 q16,-22 46,-20 q30,2 40,20z', C.rock2) + p('M470,198 q-2,-12 10,-14 q10,-10 22,-4 q6,6 0,12 q8,6 16,6 h-50z', C.rock3) +
    ground(C.navy, 'M0,214 Q150,206 300,214 T600,210 V240 H0Z'),

  // Day 2: swim with dolphins, then a sunset seal kayak.
  dolphins: () => sky() + sun(420, 80, 40) +
    peak(-20, 260, 110, 50, C.mauve, C.mauve2) + peak(150, 330, 240, 80, C.mauve, C.mauve2, false) +
    p(`M0,132 H${W} V${H} H0Z`, C.navy) + p('M0,132 H600 V146 Q300,132 0,150Z', C.teal) +
    streaks([[40, 170, 80], [260, 196, 110], [460, 166, 70]], C.cream, .45) +
    dolphin(220, 150, 1.05) + dolphin(390, 178, .6, C.coral, 'leap l2') + kayak(520, 206),

  // Day 3: Tekapo hot pools, the stone church, then the stars.
  'tekapo-stars': () => sky('night') +
    `<g fill="${C.star}">` + together([[60, 30], [120, 64], [180, 24], [250, 50], [330, 22], [390, 58], [450, 30], [560, 46], [90, 100], [300, 90], [520, 96]], ([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.6 : 2.4}"/>`) + `</g>` +
    moon(500, 52) + `<path d="M0,120 Q300,10 600,110" fill="none" stroke="${C.star}" stroke-width="40" opacity=".06"/>` +
    peak(-40, 260, 110, 92, '#4b5a80', C.blue3) + peak(170, 470, 320, 76, '#4b5a80', C.blue3) + peak(380, 680, 530, 104, '#4b5a80', C.blue3) +
    p(`M0,170 H${W} V${H} H0Z`, C.sea2) + streaks([[60, 186, 60], [280, 200, 80], [470, 184, 60]], C.star, .35) +
    p('M330,174 q80,-22 170,-14 q60,4 100,10 V180 H330Z', C.green3) +
    `<g transform="translate(420,166)">` + p('M-24,0 v-22 l24,-16 l24,16 v22z', C.cream) + p('M-28,-20 l28,-20 l28,20 h-6 l-22,-15 l-22,15z', C.rock2) + `<rect x="-5" y="-14" width="10" height="14" rx="5" fill="${C.gold}"/><path d="M0,-40 v-12 M-5,-47 h10" stroke="${C.cream}" stroke-width="2.4"/></g>` +
    p('M40,210 q60,-14 120,0 q-60,12 -120,0z', C.sea) + `<g class="steam" fill="none" stroke="${C.star}" stroke-width="2.4" stroke-linecap="round" opacity=".5"><path d="M74,198 q-6,-10 0,-18 q6,-8 0,-16"/><path d="M104,196 q-6,-10 0,-18 q6,-8 0,-16"/><path d="M132,198 q-6,-10 0,-18"/></g>` +
    ground(C.navy2, 'M0,220 Q150,214 300,220 T600,216 V240 H0Z'),

  // Day 4: Aoraki / Mt Cook, two big hikes to the tarns and the glacier lake.
  aoraki: () => sky() + sun(470, 70, 36) +
    peak(90, 520, 300, 14, C.blue, C.blue2) + peak(-40, 240, 110, 84, C.blue2, C.blue3) + peak(420, 680, 560, 90, C.blue2, C.blue3) +
    p('M0,168 Q140,136 300,158 T600,148 V240 H0Z', C.teal) +
    p('M240,176 q60,-12 130,0 q-60,10 -130,0z', C.foam, ' opacity=".7"') +
    p('M0,196 Q170,176 330,192 T600,184 V240 H0Z', C.green) +
    `<path d="M80,236 Q180,196 280,196 T450,180" fill="none" stroke="${C.cream}" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/>` +
    figure(286, 196, C.navy, .9) + figure(304, 194, C.coral2, .85) + pines([[540, 206, .9], [572, 210, 1.1], [30, 214, 1]]) +
    ground(),

  // Day 5: Rob Roy Glacier, Wishbone Falls, and the lone Wānaka tree at sunset.
  'glacier-falls': () => sky('dusk') + sun(470, 120, 38) +
    peak(-60, 300, 110, 26, C.mauve, C.mauve2) + peak(150, 400, 270, 70, C.mauve2, '#5f4563') +
    p('M86,62 q24,-10 46,2 q6,26 0,44 l-8,-6 l-6,10 l-8,-8 l-8,8 q-12,-24 -16,-50z', '#e7f2f0') +
    fall(96, 104, 168, 26) +
    p(`M0,166 H${W} V${H} H0Z`, C.sea2) + streaks([[250, 186, 70], [380, 200, 110]], C.cream, .4) +
    p('M0,172 Q70,160 130,174 Q170,186 200,240 H0Z', C.green2) +
    `<g transform="translate(450,196)">` + p('M-3,10 q-2,-24 2,-40 l4,0 q4,16 2,40z', C.navy) + p('M-34,-30 q-6,-22 16,-28 q8,-14 26,-8 q20,-6 26,12 q16,8 4,24 q-6,10 -22,6 q-12,8 -26,2 q-18,2 -24,-8z', C.navy) + `</g>` +
    p('M420,212 q30,6 60,0 q-30,10 -60,0z', C.navy, ' opacity=".5"') +
    pines([[30, 226, 1], [64, 230, 1.2]], C.green3) + ground(C.navy, 'M0,222 Q150,216 300,222 T600,218 V240 H0Z'),

  // Day 6: canyoning: abseil down a waterfall into a deep green pool.
  canyon: () => sky('pale') + sun(300, 30, 26) +
    p('M0,0 H220 Q196,50 214,90 Q186,140 206,190 Q192,220 200,240 H0Z', C.rock) + p('M0,0 H120 Q100,80 130,240 H0Z', C.rock2) +
    p('M600,0 H390 Q414,60 392,100 Q420,150 400,200 Q410,224 404,240 H600Z', C.rock2) + p('M600,0 H500 Q520,100 490,240 H600Z', C.rock3) +
    pines([[60, 30, .8], [96, 22, .7], [500, 26, .8], [548, 34, .9]], C.green3) +
    fall(280, 0, 190, 50) +
    `<path d="M248,0 V112" stroke="${C.navy}" stroke-width="2"/>` +
    `<g class="bob"><g transform="translate(248,134) rotate(-18)">${figure(0, 0, C.coral, 1)}</g></g>` +
    p('M190,240 Q210,196 304,192 Q400,196 416,240Z', C.sea) + streaks([[250, 214, 60], [330, 224, 50]], C.cream, .5) +
    figure(370, 222, C.navy, .8) + ground(C.rock3, 'M0,228 Q150,222 190,228 L190,240 H0Z M416,228 Q500,222 600,226 V240 H416Z'),

  // Day 7: Haast Pass waterfalls, the Blue Pools swing bridge, lake swims.
  'blue-pools': () => `<rect width="${W}" height="${H}" fill="${C.green}"/>` +
    p('M0,0 H210 L170,240 H0Z', C.green2) + p(`M${W},0 H400 L440,240 H${W}Z`, C.green2) +
    pines([[50, 120, 1.4], [110, 100, 1.1], [500, 110, 1.3], [560, 126, 1.5]], C.green3) +
    fall(270, 0, 158, 60) +
    p(`M0,160 Q300,140 ${W},160 V${H} H0Z`, C.sea) + p('M220,164 q80,-18 160,0 q-80,10 -160,0z', C.cream, ' opacity=".85"') +
    `<path d="M120,120 Q300,166 480,120" fill="none" stroke="${C.navy}" stroke-width="3"/><path d="M120,110 Q300,156 480,110" fill="none" stroke="${C.navy}" stroke-width="2"/>` +
    Array.from({ length: 11 }, (_, i) => { const x = 140 + i * 30, t = (x - 120) / 360, y = 110 + 4 * 46 * t * (1 - t) / 2; return `<path d="M${x},${y.toFixed(1)} v10" stroke="${C.navy}" stroke-width="1.6"/>` }).join('') +
    figure(286, 140, C.coral, .7) + figure(304, 142, C.navy, .7) +
    streaks([[60, 186, 70], [420, 194, 90]], C.foam, .5) + ground(C.navy, 'M0,214 Q300,204 600,214 V240 H0Z'),

  // Day 8: mountain carts at Cardrona, then the long road into Fiordland.
  carts: () => sky() + sun(110, 62, 34) +
    peak(260, 640, 450, 30, C.blue, C.blue2) + peak(140, 420, 290, 76, C.mauve, C.mauve2) +
    p(`M-10,100 Q200,90 360,170 T610,230 V${H} H-10Z`, C.olive) +
    `<path d="M10,108 Q200,104 330,172 T610,236" fill="none" stroke="${C.sand}" stroke-width="14" stroke-linecap="round"/>` +
    `<g class="bob"><g transform="translate(250,140) rotate(24)">` + p('M-32,0 h54 q8,0 10,-8 l-12,-2 h-30 q-16,0 -22,10z', C.coral) + `<circle cx="-22" cy="4" r="7" fill="${C.navy}"/><circle cx="20" cy="4" r="7" fill="${C.navy}"/>${figure(-4, -4, C.navy, .8)}</g></g>` +
    pines([[60, 100, .7], [92, 96, .8], [540, 218, 1], [580, 214, 1.1]], C.green3) + birds([[190, 52], [214, 42]]) +
    ground(C.green3, 'M0,228 Q200,218 400,228 T600,224 V240 H0Z'),

  // Day 9: sunrise kayak under Mitre Peak in Milford Sound.
  milford: () => sky('dusk') + sun(300, 136, 44) +
    p(`M150,${H} L260,18 L300,90 L330,60 L420,${H}Z`, C.blue2) + p('M242,52 L260,18 L278,50 L266,46 L258,56Z', C.cream) +
    p(`M-20,${H} L50,64 L130,150 L180,${H}Z`, C.blue3) + p(`M380,${H} L470,58 L560,140 L620,90 V${H}Z`, C.blue3) +
    fall(508, 110, 166, 12) +
    p(`M0,166 H${W} V${H} H0Z`, C.navy) + p('M210,166 l90,40 l90,-40z', C.sand, ' opacity=".35"') +
    streaks([[40, 186, 70], [420, 190, 90], [120, 210, 60]], C.cream, .4) + kayak(250, 206) + birds([[120, 70], [142, 62], [450, 40]]),

  // Day 10: whitewater rafting through the Shotover canyon.
  rafting: () => sky() + sun(470, 50, 30) +
    p('M0,24 Q70,40 130,30 Q170,80 176,140 Q186,200 214,240 H0Z', C.rock) + p('M0,60 Q60,90 90,240 H0Z', C.rock2) +
    p(`M${W},20 Q520,36 460,50 Q430,110 420,150 Q410,200 380,240 H${W}Z`, C.rock2) + p(`M${W},70 Q540,130 520,240 H${W}Z`, C.rock3) +
    pines([[34, 34, .7], [76, 30, .8], [530, 34, .8], [572, 28, .9]], C.green3) +
    p('M150,240 Q190,150 240,104 Q290,72 390,84 Q420,150 400,240Z', C.sea) +
    streaks([[200, 196, 40], [260, 146, 30], [330, 120, 30], [340, 210, 40]], C.cream, .7) +
    `<g class="bob"><g transform="translate(300,180) rotate(-8)">${figure(-28, -6, C.navy, .8)}${figure(0, -6, C.coral2, .8)}${figure(28, -6, C.navy, .8)}` +
    p('M-56,0 q0,-14 14,-14 h84 q14,0 14,14 q0,14 -14,14 h-84 q-14,0 -14,-14z', C.sand) + `</g></g>` +
    ground(C.rock3, 'M0,226 Q100,220 170,226 L160,240 H0Z M400,240 L410,226 Q500,220 600,224 V240Z'),

  // Day 11: the Nevis swing, the Skyline gondola and the luge above the lake.
  gondola: () => sky() + sun(100, 60, 34) +
    peak(250, 650, 450, 36, C.blue, C.blue2) + peak(110, 390, 240, 80, C.mauve, C.mauve2) +
    p(`M0,190 H${W} V${H} H0Z`, C.sea) + streaks([[300, 204, 80], [460, 214, 70]], C.cream, .45) +
    p('M-10,240 L-10,120 Q120,110 220,196 L230,240Z', C.olive2) +
    `<path d="M24,138 L570,40" stroke="${C.navy}" stroke-width="2.4"/><path d="M570,40 v34 M24,138 v28" stroke="${C.navy}" stroke-width="4"/>` +
    `<g class="cable"><g transform="translate(330,94)"><path d="M0,-10 v-12" stroke="${C.navy}" stroke-width="2.4"/><rect x="-18" y="-10" width="36" height="30" rx="7" fill="${C.coral}"/><rect x="-12" y="-4" width="24" height="12" rx="3" fill="${C.cream}"/></g></g>` +
    `<path d="M120,150 q40,6 60,30 q16,24 50,24" fill="none" stroke="${C.sand}" stroke-width="10" stroke-linecap="round"/>` +
    pines([[34, 130, .8], [72, 132, .9]], C.green3) + ground(),

  // Day 12: river sledging, then soaking in a hot pool above the river.
  'hot-pools': () => sky('dusk') + sun(470, 100, 34) +
    peak(-40, 270, 120, 48, C.mauve, C.mauve2) + peak(150, 450, 300, 84, C.mauve2, '#5f4563') +
    p('M0,144 Q160,124 300,144 T600,134 V240 H0Z', C.olive2) +
    p(`M0,196 Q150,180 300,196 T600,190 V${H} H0Z`, C.sea) +
    `<g transform="translate(410,168)">` + p('M-60,0 h120 l-8,28 h-104z', C.rock2) + p('M-58,-6 h116 v8 h-116z', C.sea) + figure(-16, 0, C.coral, .75) + figure(14, 0, C.navy, .75) + `</g>` +
    `<g class="steam" fill="none" stroke="${C.cream}" stroke-width="2.6" stroke-linecap="round" opacity=".7"><path d="M380,150 q-6,-10 0,-18 q6,-8 0,-16"/><path d="M414,146 q-6,-10 0,-18 q6,-8 0,-16"/><path d="M444,150 q-6,-10 0,-18"/></g>` +
    `<g class="bob"><g transform="translate(150,212)">` + p('M-28,0 q0,-12 12,-12 h34 q8,0 8,10 v4 h-54z', C.sand) + figure(4, -8, C.navy, .7) + `</g></g>` +
    pines([[40, 144, .9], [74, 140, 1], [566, 138, 1]], C.green3) + ground(C.navy, 'M0,226 Q150,220 300,226 T600,222 V240 H0Z'),

  // Day 13: fly north, Kitekite Falls, then sunset at Piha's Lion Rock.
  piha: () => sky('dusk') + sun(470, 150, 44) +
    `<g class="fly"><g transform="translate(150,52) rotate(-6) scale(.5)">` + p('M-80,0 q0,-14 20,-14 h104 q30,0 46,12 q4,6 -4,8 q-14,6 -42,6 h-104 q-20,0 -20,-12z', C.cream) + p('M-6,4 l-32,40 h20 l46,-40z', C.coral2) + `</g></g>` +
    p(`M-10,${H} L-10,84 Q40,74 84,124 Q114,160 150,${H}Z`, C.green2) + fall(36, 104, 176, 14) +
    p(`M0,178 H${W} V${H} H0Z`, C.sea2) + streaks([[180, 196, 60], [500, 196, 70]], C.cream, .4) +
    p('M250,190 q-10,-54 20,-74 q12,-32 42,-28 q32,6 36,42 q20,22 26,60z', C.rock3) +
    p(`M0,206 Q300,196 ${W},214 V${H} H0Z`, '#2b2623') + figure(480, 214, C.coral, .7) + figure(496, 214, C.cream, .7) + birds([[380, 66], [402, 56]]),

  // Day 14: Waitomo Black Abyss: abseil and float under the glowworms.
  glowworms: () => `<rect width="${W}" height="${H}" fill="#14222b"/>` +
    `<g>` + together(Array.from({ length: 56 }, (_, i) => i), (i) => { const x = 10 + ((i * 137) % 580), y = 34 + ((i * 59) % 110), r = 1.4 + (i % 3) * .8; return `<g><circle cx="${x}" cy="${y}" r="${r * 3.2}" fill="#8fe3c4" opacity=".16"/><circle cx="${x}" cy="${y}" r="${r}" fill="#d4fbe8"/></g>` }) + `</g>` +
    p('M0,0 H600 V30 q-60,26 -120,10 q-60,26 -130,8 q-70,26 -140,4 q-60,22 -120,6 q-50,18 -90,6Z', '#0d171e') +
    p('M0,240 V150 q60,-20 120,10 q40,20 80,40 V240Z', '#0d171e') + p('M600,240 V140 q-60,-10 -110,20 q-30,20 -70,40 V240Z', '#0d171e') +
    p('M140,240 q160,-60 320,0z', '#1f4f5c') + streaks([[250, 222, 40], [320, 230, 30]], '#8fe3c4', .4) +
    `<g class="bob"><g transform="translate(300,216)"><ellipse cx="0" cy="0" rx="30" ry="9" fill="#0d171e"/>${figure(0, -4, C.coral, .8)}<circle cx="0" cy="-30" r="3.4" fill="${C.star}"/></g></g>`,

  // Day 15: kayak to Cathedral Cove, then dig a pool at Hot Water Beach.
  'cathedral-cove': () => sky() + sun(250, 60, 36) +
    p(`M0,150 H${W} V${H} H0Z`, C.sea) + streaks([[40, 172, 70], [160, 190, 60]], C.cream, .5) +
    p(`M330,${H} L338,120 Q344,70 392,58 Q470,44 560,66 Q600,76 610,90 V${H} H560 L540,176 Q520,110 496,108 Q470,110 452,176 L436,${H}Z`, C.cream) +
    p('M338,120 Q344,70 392,58 L380,240 H330Z', '#e3d2b2') +
    p('M380,62 q40,-22 100,-20 q50,0 110,22 l0,6 q-60,-18 -110,-18 q-56,0 -100,18z', C.green2) +
    pines([[404, 58, .7], [436, 50, .8], [530, 52, .7]], C.green3) +
    kayak(210, 186) + ground(C.sand, 'M0,212 Q150,204 300,214 T600,208 V240 H0Z') +
    p('M70,226 q20,-8 40,0 q-20,8 -40,0z', C.sea) + `<g class="steam" fill="none" stroke="${C.cream}" stroke-width="2.4" stroke-linecap="round"><path d="M82,216 q-4,-8 0,-14"/><path d="M96,216 q-4,-8 0,-14"/></g>`,

  // Day 16: the last morning, Auckland's tower by the harbour, and the flight home.
  home: () => sky() + sun(120, 64, 34) +
    `<g fill="${C.blue2}"><path d="M250,184 v-40 h20 v-20 h24 v60z M300,184 v-54 h26 v54z M340,184 v-30 h20 v30z M420,184 v-46 h24 v46z M460,184 v-26 h18 v26z"/></g>` +
    `<path d="M392,184 v-86" stroke="${C.navy}" stroke-width="6"/><ellipse cx="392" cy="104" rx="14" ry="7" fill="${C.navy}"/><path d="M392,96 v-40" stroke="${C.navy}" stroke-width="3"/>` +
    p(`M0,182 H${W} V${H} H0Z`, C.sea) + streaks([[60, 198, 60], [300, 204, 80], [480, 196, 60]], C.cream, .5) +
    p('M0,186 q60,-30 140,-8 q20,6 30,14 H0Z', C.olive2) +
    `<g class="fly"><g transform="translate(210,110) rotate(-18) scale(.8)">` + p('M-80,0 q0,-14 20,-14 h104 q30,0 46,12 q4,6 -4,8 q-14,6 -42,6 h-104 q-20,0 -20,-12z', C.cream) + p('M-6,4 l-32,40 h20 l46,-40z', C.coral) + p('M-60,-12 l-20,-28 h16 l28,28z', C.coral) + `</g></g>` +
    p('M528,170 l10,-34 l10,34z', C.cream) + p('M516,174 q22,8 44,0z', C.coral2) + ground(),

  // Fallback for a day with no picture yet: a trail into the hills.
  trail: () => sky() + sun(460, 66, 34) +
    peak(150, 530, 340, 36, C.blue, C.blue2) + peak(-30, 260, 110, 80, C.mauve, C.mauve2) +
    p('M0,170 Q150,136 300,160 T600,150 V240 H0Z', C.olive) + p('M0,200 Q160,184 300,198 T600,192 V240 H0Z', C.green) +
    `<path d="M120,236 Q220,196 300,192 T470,166" fill="none" stroke="${C.cream}" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/>` +
    figure(300, 194, C.navy, .85) + figure(318, 190, C.coral2, .8) + pines([[40, 214, 1], [74, 218, .8], [560, 204, 1]], C.green3) + ground(),
}

// The motion. Every moving part changes in steps on one shared beat, ten a second, instead of on
// every screen frame: the parts are small and slow, so the steps don't show, but the browser repaints
// the picture ten times a second rather than sixty. Easing is kept by giving each swing eight
// keyframes along a sine, with the steps inside each one. Delays are whole beats so all parts change
// on the same beat.
const FPS = 10
const r2 = (v) => +v.toFixed(2)
// A swing out and back (v goes 0, 1, 0 along a sine), or one way (half: 0 to 1, for alternate).
const swing = (name, seconds, frame, half = false) => {
  const segs = half ? 4 : 8, steps = (seconds * FPS) / segs
  if (!Number.isInteger(steps)) throw new Error(`${name}: ${seconds}s doesn't fit the beat`)
  const keys = Array.from({ length: segs + 1 }, (_, k) => {
    const v = half ? (1 - cos((Math.PI * k) / segs)) / 2 : (1 - cos((2 * Math.PI * k) / segs)) / 2
    return `${r2((k / segs) * 100)}%{${frame(r2(Math.abs(v) < 1e-9 ? 0 : v))}}`
  }).join('')
  return { keys: `@keyframes ${name}{${keys}}`, timing: `${seconds}s steps(${steps})` }
}
const motion = {
  tw: swing('tw', 3.2, (v) => `opacity:${r2(1 - 0.75 * v)}`),
  bob: swing('bob', 3.2, (v) => `transform:translateY(${r2(-3 * v)}px)`),
  leap: swing('leap', 4, (v) => `transform:translate(${r2(4 * v)}px,${r2(-7 * v)}px)`),
  lap: swing('lap', 4.8, (v) => `transform:translateX(${r2(8 * v)}px)`),
  fly: swing('fly', 6.4, (v) => `transform:translate(${r2(6 * v)}px,${r2(-5 * v)}px)`),
  steam: swing('steam', 3.2, (v) => `opacity:${r2(1 - 0.75 * v)};transform:translateY(${r2(-4 * v)}px)`),
  cable: swing('cable', 8.8, (v) => `transform:translate(${r2(-60 * v)}px,${r2(11 * v)}px)`, true),
}
// Only the rules a picture uses, so each file stays small.
const css = (body) => {
  const has = (c) => new RegExp(`class="[^"]*\\b${c}\\b`).test(body)
  const rules = []
  if (has('flow')) rules.push(`.flow path{animation:flow 1.1s steps(11) infinite}@keyframes flow{to{stroke-dashoffset:-48}}`)
  if (has('twinkle')) rules.push(`.twinkle{animation:tw ${motion.tw.timing} infinite}.t1{animation-delay:-1s}.t2{animation-delay:-2.1s}`, motion.tw.keys)
  for (const c of ['bob', 'lap', 'fly', 'steam']) if (has(c)) rules.push(`.${c}{animation:${c} ${motion[c].timing} infinite}`, motion[c].keys)
  if (has('leap')) rules.push(`.leap{animation:leap ${motion.leap.timing} infinite}.l2{animation-delay:-1.9s}`, motion.leap.keys)
  if (has('cable')) rules.push(`.cable{animation:cable ${motion.cable.timing} infinite alternate}`, motion.cable.keys)
  return rules.join('') + `@media (prefers-reduced-motion:reduce){*{animation:none!important}}`
}

const out = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web', 'drawings')
fs.mkdirSync(out, { recursive: true })
for (const f of fs.readdirSync(out)) if (f.endsWith('.svg')) fs.rmSync(path.join(out, f))
const svg = (body, css) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${css ? `<style>${css}</style>` : ''}${body}${grain}</svg>\n`
for (const [name, draw] of Object.entries(scenes)) {
  uid = 0
  const body = draw()
  fs.writeFileSync(path.join(out, `${name}.${VERSION}.svg`), svg(body, css(body)))
  // The still copy: the same picture with nothing moving.
  fs.writeFileSync(path.join(out, `${name}.${VERSION}.still.svg`), svg(body, ''))
}
console.log(`drew ${Object.keys(scenes).length} scenes (moving and still) to ${out}`)
