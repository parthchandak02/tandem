// Draws the day pictures: one small cartoon per kind of day, all in the same hand (Parth, 16 Dec 2026:
// "a single drawing that has the essence of that full day ... cohesive with the way we've built the site").
// Every scene shares one palette, one ink line, one paper grain and one sky, so they read as a set.
// Run: node scripts/drawings.mjs  (writes web/drawings/*.svg). A day can also point at its own image
// (the Days "Drawing" column), so a picture made elsewhere can replace any of these.
import fs from 'node:fs'
import path from 'node:path'

const W = 600, H = 240
const INK = '#2f261c'
const C = {
  sky: '#f4e6c8', skyLow: '#f7eedb', dusk: '#f1c793', duskLow: '#f6dcb4', night: '#283049', nightLow: '#3d4463',
  sun: '#e9a93c', sunGlow: '#f3cf86', star: '#f8e7b2',
  far: '#b6a8c6', far2: '#a294b6', snow: '#fbf5e8',
  hill: '#a5ae6c', hill2: '#86934f', near: '#5d7442', deep: '#435833',
  rock: '#b59474', rock2: '#8e7258', sand: '#ead2a4',
  water: '#86bdbc', water2: '#5f9ea0', foam: '#eef6f0', pool: '#4fb3b0',
  hot: '#d1683a', gold: '#e6b566', cream: '#fbf5e8', red: '#c4512b', blue: '#5a87b8', cloud: '#fffaf0',
}
const line = (w = 2.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`

// ---- parts ----------------------------------------------------------------------------------------
const sky = (kind = 'day') => {
  const [a, b] = kind === 'night' ? [C.night, C.nightLow] : kind === 'dusk' ? [C.dusk, C.duskLow] : [C.sky, C.skyLow]
  return `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#sky)"/>`
}
const sun = (x, y, r = 22) => `<g class="glow"><circle cx="${x}" cy="${y}" r="${r + 12}" fill="${C.sunGlow}" opacity=".55"/></g><circle cx="${x}" cy="${y}" r="${r}" fill="${C.sun}" ${line(2.2)}/>`
const moon = (x, y) => `<path d="M${x + 8},${y - 16} a18,18 0 1,0 10,30 a14,14 0 1,1 -10,-30z" fill="${C.star}" ${line(2)}/>`
const cloud = (x, y, s = 1, cls = 'drift') => `<g class="${cls}"><g transform="translate(${x},${y}) scale(${s})"><path d="M0,0 h70 a14,14 0 0,0 -14,-16 a18,18 0 0,0 -30,-6 a14,14 0 0,0 -22,10 a12,12 0 0,0 -4,12z" fill="${C.cloud}" ${line(2.2)}/></g></g>`
const stars = (pts) => pts.map(([x, y, r = 2.2], i) => `<g class="twinkle t${i % 3}"><path d="M${x},${y - r * 2} L${x + r * .6},${y - r * .6} L${x + r * 2},${y} L${x + r * .6},${y + r * .6} L${x},${y + r * 2} L${x - r * .6},${y + r * .6} L${x - r * 2},${y} L${x - r * .6},${y - r * .6}Z" fill="${C.star}"/></g>`).join('')
const ridge = (d, fill, w = 2.4) => `<path d="${d}" fill="${fill}" ${line(w)}/>`
// A peak with a snow cap, given its foot and tip.
const peak = (x0, x1, tx, ty, fill = C.far, cap = true) => {
  const base = H
  const capL = tx - (tx - x0) * 0.28, capR = tx + (x1 - tx) * 0.28, capY = ty + (base - ty) * 0.28
  const capPath = `M${capL},${capY} L${tx},${ty} L${capR},${capY} L${capR - 10},${capY + 8} L${tx + 4},${capY - 2} L${tx - 8},${capY + 9} Z`
  return `<path d="M${x0},${base} L${tx},${ty} L${x1},${base} Z" fill="${fill}" ${line(2.4)}/>` + (cap ? `<path d="${capPath}" fill="${C.snow}" ${line(2)}/>` : '')
}
const pine = (x, y, s = 1, fill = C.near) => `<g transform="translate(${x},${y}) scale(${s})"><path d="M0,-34 L10,-16 L6,-16 L14,-2 L-14,-2 L-6,-16 L-10,-16 Z" fill="${fill}" ${line(2.2 / s)}/><path d="M0,-2 V6" ${line(2.4 / s)}/></g>`
const pines = (list, fill) => list.map(([x, y, s]) => pine(x, y, s, fill)).join('')
const waves = (y, x0 = 0, x1 = W, cls = 'lap') => {
  let d = ''
  for (let x = x0 + 20; x < x1 - 20; x += 64) d += `M${x},${y} q8,-6 16,0 q8,6 16,0 `
  return `<g class="${cls}"><path d="${d}" fill="none" stroke="${C.foam}" stroke-width="2.4" stroke-linecap="round"/></g>`
}
const water = (y, fill = C.water) => `<path d="M0,${y} H${W} V${H} H0 Z" fill="${fill}" ${line(2.4)}/>`
// Falling water: a ribbon with moving streaks, then a splash.
const fall = (x, y0, y1, w = 26) => `<path d="M${x},${y0} h${w} l4,${y1 - y0} h-${w + 8} z" fill="${C.foam}" ${line(2.2)}/>` +
  `<g class="flow"><path d="M${x + 7},${y0 + 6} V${y1 - 6} M${x + 15},${y0 + 2} V${y1 - 4} M${x + 22},${y0 + 8} V${y1 - 8}" stroke="${C.water}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="10 9" fill="none"/></g>` +
  `<path d="M${x - 14},${y1 + 2} q8,-12 18,-4 q6,-10 16,-2 q8,-8 16,2 q10,-4 12,6 z" fill="${C.foam}" ${line(2)}/>`
// People: round head, simple body, arms. c = jacket colour.
const person = (x, y, c = C.hot, s = 1, arms = 'down') => `<g transform="translate(${x},${y}) scale(${s})">` +
  `<path d="M-6,0 q0,-14 6,-16 q6,2 6,16 z" fill="${c}" ${line(2.2 / s)}/>` +
  `<circle cx="0" cy="-21" r="5.5" fill="#f2cfa6" ${line(2 / s)}/>` +
  (arms === 'up' ? `<path d="M-4,-12 l-6,-10 M4,-12 l6,-10" ${line(2.2 / s)}/>` : arms === 'paddle' ? `<path d="M-14,-18 L14,-4" ${line(2.6 / s)}/><path d="M-18,-20 l-4,-2 M18,-2 l4,2" stroke="${INK}" stroke-width="${5 / s}" stroke-linecap="round"/>` : '') +
  `</g>`
const hiker = (x, y, c = C.hot, s = 1) => person(x, y, c, s) + `<path d="M${x + 6 * s},${y - 2 * s} l7,${-20 * s}" ${line(2)}/>` + `<rect x="${x - 10 * s}" y="${y - 15 * s}" width="${6 * s}" height="${10 * s}" rx="2" fill="${C.gold}" ${line(1.8)}/>`
const kayak = (x, y, c = C.hot, s = 1, two = false) => `<g class="bob"><g transform="translate(${x},${y}) scale(${s})">` +
  (two ? person(-12, -2, C.blue, 0.9, 'paddle') + person(12, -2, C.hot, 0.9) : person(0, -2, C.blue, 0.95, 'paddle')) +
  `<path d="M-38,0 q38,14 76,0 q-6,-6 -12,-6 h-52 q-6,0 -12,6z" fill="${c}" ${line(2.4)}/></g></g>`
const dolphin = (x, y, s = 1, flip = false, cls = 'leap') => `<g class="${cls}"><g transform="translate(${x},${y}) scale(${flip ? -s : s},${s})">` +
  `<path d="M-42,10 q-6,-6 -2,-14 q8,4 10,10 q18,-26 50,-28 q10,-12 14,-2 q14,2 22,10 q2,4 -4,4 h-12 q-10,14 -30,18 q-24,6 -36,6 q-6,8 -14,8 q2,-6 2,-12z" fill="${C.blue}" ${line(2.4 / s)}/>` +
  `<path d="M-12,8 q20,4 40,-6" fill="none" stroke="${C.cream}" stroke-width="${3 / s}" stroke-linecap="round" opacity=".8"/>` +
  `<circle cx="32" cy="-14" r="2.4" fill="${INK}"/>` +
  `<path d="M38,-6 q4,2 8,0" ${line(1.8 / s)} fill="none"/></g></g>`
const seal = (x, y, s = 1) => `<g transform="translate(${x},${y}) scale(${s})"><path d="M-30,0 q-4,-10 8,-12 q10,-2 18,-10 q8,-12 20,-8 q10,4 6,14 q-2,6 -8,8 q6,8 18,8 h-62z" fill="#8a7a6a" ${line(2.2 / s)}/><circle cx="8" cy="-22" r="2" fill="${INK}"/><path d="M14,-18 l6,-1 M14,-16 l6,1" ${line(1.2 / s)}/></g>`
const car = (x, y, s = 1) => `<g class="bob"><g transform="translate(${x},${y}) scale(${s})"><path d="M-30,0 v-10 q0,-4 4,-5 l8,-2 l8,-10 q3,-3 7,-3 h20 q4,0 6,3 l7,10 l6,2 q4,1 4,5 v10z" fill="${C.cream}" ${line(2.4 / s)}/><path d="M-8,-17 l6,-8 h8 v8z M10,-17 v-8 h7 l5,8z" fill="${C.water}" ${line(1.8 / s)}/><circle cx="-16" cy="0" r="6" fill="${INK}"/><circle cx="18" cy="0" r="6" fill="${INK}"/><circle cx="-16" cy="0" r="2" fill="${C.cream}"/><circle cx="18" cy="0" r="2" fill="${C.cream}"/></g></g>`
const plane = (x, y, s = 1, rot = -8) => `<g class="fly"><g transform="translate(${x},${y}) rotate(${rot}) scale(${s})">` +
  `<path d="M-50,-2 q0,-10 14,-10 h60 q20,0 30,8 q4,4 -2,6 q-10,4 -28,4 h-58 q-16,0 -16,-8z" fill="${C.cream}" ${line(2.4 / s)}/>` +
  `<path d="M-4,0 l-18,26 h12 l26,-26z" fill="${C.hot}" ${line(2.2 / s)}/>` +
  `<path d="M-36,-12 l-12,-18 h10 l18,18z" fill="${C.hot}" ${line(2.2 / s)}/>` +
  `<path d="M-16,-6 h42" stroke="${C.water2}" stroke-width="${4 / s}" stroke-dasharray="4 5" stroke-linecap="round"/>` +
  `<path d="M42,-8 q6,0 10,4 h-12z" fill="${C.water}" ${line(1.6 / s)}/></g></g>`
const trail = (d) => `<path d="${d}" fill="none" stroke="${C.cream}" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/>`
const birds = (pts) => pts.map(([x, y]) => `<path d="M${x - 7},${y} q4,-5 7,0 q3,-5 7,0" fill="none" ${line(1.8)}/>`).join('')
const grain = `<defs><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .18  0 0 0 0 .14  0 0 0 0 .1  0 0 0 .55 0"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs><rect width="${W}" height="${H}" fill="#000" filter="url(#grain)" opacity=".32"/>`

// ---- scenes ---------------------------------------------------------------------------------------
const scenes = {
  // Day 0: the long flight south.
  plane: () => sky('dusk') + sun(470, 150, 30) + cloud(40, 70, 1.1) + cloud(400, 56, .8) +
    ridge(`M0,190 q80,-24 150,-6 q60,-30 140,-8 q80,-22 150,0 q90,-26 160,-4 V240 H0Z`, C.cloud) +
    ridge(`M0,214 q100,-18 190,0 q110,-22 220,0 q90,-16 190,-2 V240 H0Z`, C.foam) +
    trail(`M40,170 Q220,60 470,92`) + plane(300, 92, 1.25, -10) + birds([[520, 120], [540, 108]]),

  // Day 1: land, pick up the car, drive the coast to the seals.
  'coast-road': () => sky() + sun(520, 54) + cloud(90, 56, .9) +
    peak(250, 520, 400, 40, C.far) + peak(380, 640, 520, 70, C.far2) +
    ridge(`M0,120 q90,-30 180,-6 q60,10 120,16 L300,240 H0Z`, C.hill) +
    water(150) + waves(178) + waves(206, 0, 600, 'lap l2') +
    ridge(`M0,150 q60,-8 110,4 q50,14 70,40 q10,22 40,46 H0Z`, C.hill2) +
    `<path d="M-6,150 Q70,136 120,160 T200,240" fill="none" stroke="${C.cream}" stroke-width="10" stroke-linecap="round"/><path d="M-6,150 Q70,136 120,160 T200,240" fill="none" stroke="${INK}" stroke-width="1.6" stroke-dasharray="8 8"/>` +
    car(82, 150, .8) + ridge(`M420,206 q20,-22 54,-18 q30,4 40,18 z`, C.rock) + seal(468, 188, .8),

  // Day 2: swim with dolphins, kayak at sunset with seals.
  dolphins: () => sky() + sun(90, 60) + cloud(380, 48, .9) +
    peak(380, 640, 520, 46, C.far) + peak(280, 470, 380, 80, C.far2) +
    water(140) + waves(170) + waves(206, 0, 600, 'lap l2') +
    dolphin(220, 132, 1.25) + dolphin(330, 160, .9, false, 'leap l2') +
    `<path d="M150,148 q20,-14 40,0 M300,172 q18,-12 36,0" fill="none" stroke="${C.foam}" stroke-width="3" stroke-linecap="round"/>` +
    kayak(500, 196, C.hot, 1, true),

  // Day 3: Tekapo hot pools, the stone church, then stars.
  'tekapo-stars': () => sky('night') + stars([[60, 40], [130, 70, 1.6], [200, 30], [260, 60, 1.6], [330, 26], [420, 52, 1.6], [470, 24], [560, 64], [100, 110, 1.4], [520, 110, 1.4]]) + moon(540, 40) +
    `<path d="M40,100 Q300,0 580,90" fill="none" stroke="${C.star}" stroke-width="30" opacity=".06" stroke-linecap="round"/>` +
    peak(-40, 280, 120, 96, '#5c5a7c') + peak(180, 500, 340, 80, '#545174') + peak(380, 660, 520, 110, '#5c5a7c') +
    water(170, '#3f6c84') + `<g class="lap"><path d="M60,196 q8,-5 16,0 q8,5 16,0 M300,214 q8,-5 16,0 q8,5 16,0 M470,192 q8,-5 16,0 q8,5 16,0" fill="none" stroke="${C.star}" stroke-width="2" opacity=".7"/></g>` +
    ridge(`M330,172 q60,-20 150,-14 q60,4 120,10 V176 H330Z`, '#4b5d3e') +
    // The little stone church
    `<g transform="translate(420,162)"><path d="M-26,0 v-24 l26,-18 l26,18 v24z" fill="#c8b394" ${line(2.2)}/><path d="M-30,-22 l30,-22 l30,22" fill="none" ${line(2.6)}/><rect x="-6" y="-14" width="12" height="14" rx="6" fill="${C.gold}" ${line(1.8)}/><path d="M0,-44 v-12 M-5,-51 h10" ${line(2)}/></g>` +
    // A steaming pool on the left
    `<path d="M40,206 q60,-16 120,0 q-60,14 -120,0z" fill="${C.pool}" ${line(2.2)}/><g class="steam"><path d="M70,196 q-6,-10 0,-18 q6,-8 0,-16 M100,194 q-6,-10 0,-18 q6,-8 0,-16 M130,196 q-6,-10 0,-18" fill="none" stroke="${C.star}" stroke-width="2" stroke-linecap="round" opacity=".6"/></g>`,

  // Day 4: Aoraki / Mt Cook, two big hikes to tarns and the glacier lake.
  aoraki: () => sky() + sun(80, 58) + cloud(170, 44, .7) + cloud(480, 70, .8) +
    peak(170, 540, 350, 16, C.far) + peak(40, 300, 170, 76, C.far2) + peak(420, 650, 540, 70, C.far2) +
    ridge(`M0,170 q120,-40 260,-16 q150,24 340,-20 V240 H0Z`, C.hill) +
    `<path d="M250,178 q50,-10 110,2 q-50,12 -110,-2z" fill="${C.water}" ${line(2)}/>` +
    `<path d="M285,186 h40" stroke="${C.foam}" stroke-width="2.4" stroke-linecap="round" class="lap"/>` +
    ridge(`M0,206 q150,-30 300,-6 q140,22 300,-12 V240 H0Z`, C.hill2) +
    trail(`M70,236 Q140,200 220,206 T380,190`) +
    // swing bridge
    `<path d="M420,202 q40,14 80,0" fill="none" ${line(2.2)}/><path d="M420,194 q40,14 80,0" fill="none" ${line(1.6)}/><path d="M430,196 v8 M445,201 v8 M460,203 v8 M475,201 v8 M490,197 v8" ${line(1.4)}/>` +
    hiker(200, 212, C.hot, .9) + hiker(226, 208, C.blue, .85) + pines([[560, 226, .9], [588, 230, 1.1], [24, 230, 1]]),

  // Day 5: Rob Roy Glacier, waterfalls, and the lone Wānaka tree at sunset.
  'glacier-falls': () => sky('dusk') + sun(470, 110, 26) + cloud(60, 40, .8) +
    peak(-40, 300, 110, 30, C.far) + peak(120, 380, 250, 70, C.far2) +
    // hanging glacier
    `<path d="M92,58 q18,-8 34,2 q4,20 0,34 l-6,-4 l-4,8 l-6,-6 l-6,6 q-8,-18 -12,-40z" fill="#dcefee" ${line(2)}/>` +
    fall(104, 92, 170, 18) +
    water(170, C.water) + waves(200, 260, 600) +
    ridge(`M0,176 q60,-12 120,0 q40,10 70,26 V240 H0Z`, C.hill2) +
    // the willow standing in the lake
    `<g transform="translate(430,190)"><path d="M0,8 q-3,-24 2,-40 M1,-18 q-10,-10 -18,-12 M2,-26 q10,-8 18,-8" fill="none" ${line(3)}/>` +
    `<path d="M-30,-34 q-6,-20 14,-26 q6,-14 22,-8 q18,-6 24,10 q16,6 6,22 q-4,10 -18,8 q-10,8 -22,2 q-18,4 -26,-8z" fill="${C.hill2}" ${line(2.2)}/>` +
    `<path d="M-20,-30 v10 M-8,-26 v14 M6,-26 v12 M18,-30 v10" fill="none" stroke="${C.near}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M-30,12 q30,8 60,0" fill="none" stroke="${C.foam}" stroke-width="2.4" stroke-linecap="round"/></g>` +
    `<path d="M410,210 q20,6 40,0 q-20,10 -40,0z" fill="${C.hill2}" opacity=".35"/>` +
    pines([[30, 230, .9], [60, 236, 1.1], [200, 236, .8]]),

  // Day 6: canyoning: abseil down a waterfall into a deep green pool.
  canyon: () => sky() + cloud(250, 30, .8) +
    ridge(`M0,0 H210 q-20,40 0,80 q-30,50 -10,100 q-20,30 -10,60 H0Z`, C.rock) +
    ridge(`M600,0 H390 q20,50 -4,90 q26,40 6,90 q16,30 8,60 H600Z`, C.rock2) +
    `<path d="M40,40 q30,10 60,0 M60,120 q30,8 50,-4 M470,60 q40,10 80,-4 M450,150 q40,8 70,-6" fill="none" ${line(1.8)} opacity=".6"/>` +
    pines([[60, 30, .8], [120, 26, .7], [480, 26, .8], [540, 32, .9]], C.near) +
    fall(270, 0, 186, 46) +
    `<path d="M200,240 q20,-40 100,-44 q90,4 110,44z" fill="${C.pool}" ${line(2.4)}/>` + waves(222, 220, 400) +
    // rope and abseiler
    `<path d="M236,0 V110" ${line(1.8)}/>` +
    `<g class="bob"><g transform="translate(236,128) rotate(-20)">${person(0, 0, C.hot, 1, 'up')}<circle cx="0" cy="-22" r="7" fill="${C.gold}" ${line(1.6)} opacity=".9"/></g></g>` +
    person(350, 214, C.blue, .8, 'up'),

  // Day 7: Haast Pass waterfalls, the Blue Pools swing bridge, lake swims.
  'blue-pools': () => sky() + sun(530, 50) + cloud(90, 46, .8) +
    peak(-30, 250, 110, 40, C.far) + peak(150, 420, 290, 60, C.far2) + peak(360, 640, 500, 80, C.far) +
    ridge(`M0,150 q60,-60 120,-50 q40,4 60,50 V240 H0Z`, C.near) +
    fall(66, 108, 186, 22) +
    pines([[150, 150, 1], [178, 154, .9], [430, 150, .9], [460, 146, 1.1], [588, 150, 1]], C.deep) +
    ridge(`M180,150 q100,-14 240,0 q80,8 180,-4 V240 H180Z`, C.hill2) +
    `<path d="M0,190 q150,-22 300,-10 q160,12 300,-4 V240 H0Z" fill="${C.pool}" ${line(2.4)}/>` + waves(214, 60, 560) +
    // swing bridge across the pools
    `<path d="M210,150 q110,40 220,0" fill="none" ${line(2.4)}/><path d="M210,140 q110,40 220,0" fill="none" ${line(1.6)}/>` +
    Array.from({ length: 9 }, (_, i) => { const x = 232 + i * 22, t = (x - 210) / 220, y = 140 + 160 * t * (1 - t) * .5 * 2; return `<path d="M${x},${y} v10" ${line(1.4)}/>` }).join('') +
    person(300, 172, C.hot, .7) + person(318, 174, C.blue, .7),

  // Day 8: mountain carts at Cardrona, then the long road into Fiordland.
  carts: () => sky() + sun(90, 50) + cloud(430, 40, .9) +
    peak(300, 640, 470, 34, C.far) + peak(160, 420, 290, 70, C.far2) +
    ridge(`M-10,96 Q200,86 360,170 T610,230 V240 H-10Z`, C.hill) +
    `<path d="M20,104 Q200,100 330,170 T610,236" fill="none" stroke="${C.sand}" stroke-width="12" stroke-linecap="round"/>` +
    `<path d="M20,104 Q200,100 330,170 T610,236" fill="none" ${line(1.6)} stroke-dasharray="3 9"/>` +
    // the cart: a three-wheeled gravity kart
    `<g class="bob"><g transform="translate(250,138) rotate(22)"><path d="M-30,0 h52 q8,0 10,-8 l-12,-2 h-30 q-14,0 -20,10z" fill="${C.hot}" ${line(2.2)}/><circle cx="-20" cy="4" r="7" fill="${INK}"/><circle cx="20" cy="4" r="7" fill="${INK}"/>${person(-4, -4, C.blue, .8, 'up')}</g></g>` +
    pines([[60, 96, .7], [90, 92, .8], [520, 220, 1], [560, 214, 1.1]], C.near) + birds([[180, 50], [204, 40]]),

  // Day 9: sunrise kayak under Mitre Peak in Milford Sound.
  milford: () => sky('dusk') + sun(300, 128, 28) +
    ridge(`M140,240 L250,20 L300,90 L330,60 L410,240Z`, '#7a7398') + `<path d="M232,58 L250,20 L268,56 L256,50 L248,62Z" fill="${C.snow}" ${line(2)}/>` +
    ridge(`M-20,240 L40,70 L120,150 L170,240Z`, '#8d86a8') + ridge(`M380,240 L470,60 L560,140 L620,90 V240Z`, '#8d86a8') +
    fall(504, 110, 168, 12) +
    water(168, '#6f9fb0') + waves(190) + waves(220, 0, 600, 'lap l2') +
    `<path d="M200,172 l100,36 l100,-36" fill="${C.sun}" opacity=".25"/>` +
    kayak(220, 210, C.hot, 1, true) + birds([[120, 70], [140, 62], [440, 40]]),

  // Day 10: whitewater rafting through the Shotover canyon.
  rafting: () => sky() + sun(530, 46) + cloud(80, 40, .8) +
    ridge(`M0,30 q60,20 120,10 q40,40 50,100 q10,50 40,100 H0Z`, C.rock) +
    ridge(`M600,24 q-80,16 -140,30 q-30,60 -40,100 q-10,40 -40,86 H600Z`, C.rock2) +
    pines([[30, 40, .7], [70, 36, .8], [520, 40, .8], [560, 34, .9]], C.near) +
    `<path d="M140,240 q40,-90 90,-140 q40,-30 140,-20 q30,60 10,160z" fill="${C.water}" ${line(2.4)}/>` +
    `<g class="lap"><path d="M190,190 q14,-10 28,0 q14,10 28,0 M250,140 q10,-8 20,0 q10,8 20,0 M330,120 q10,-8 20,0 M340,210 q14,-10 28,0" fill="none" stroke="${C.foam}" stroke-width="3" stroke-linecap="round"/></g>` +
    `<g class="bob"><g transform="translate(296,176) rotate(-8)">${person(-24, -6, C.blue, .8, 'paddle')}${person(0, -6, C.hot, .8, 'paddle')}${person(24, -6, C.blue, .8, 'paddle')}` +
    `<path d="M-50,0 q0,-14 14,-14 h72 q14,0 14,14 q0,14 -14,14 h-72 q-14,0 -14,-14z" fill="${C.gold}" ${line(2.4)}/><path d="M-36,-4 h72" ${line(1.6)}/></g></g>` +
    `<path d="M230,204 q10,-10 26,-4 q10,-12 24,0" fill="${C.foam}" ${line(1.8)}/>`,

  // Day 11: Nevis swing over the gorge, then the Skyline gondola and luge.
  gondola: () => sky() + sun(80, 54) + cloud(260, 40, .8) +
    peak(260, 640, 450, 40, C.far) + peak(120, 380, 240, 80, C.far2) +
    water(196, C.water) + waves(218) +
    ridge(`M-10,240 L-10,120 Q120,110 220,196 L230,240Z`, C.hill2) +
    `<path d="M20,140 L560,40" ${line(2)}/>` +
    `<g class="cable"><g transform="translate(330,94)"><path d="M0,-10 v-12" ${line(2)}/><rect x="-18" y="-10" width="36" height="30" rx="7" fill="${C.hot}" ${line(2.2)}/><rect x="-12" y="-4" width="24" height="12" rx="3" fill="${C.water}" ${line(1.6)}/></g></g>` +
    `<path d="M120,150 q40,6 60,30 q16,24 50,24" fill="none" stroke="${C.sand}" stroke-width="9" stroke-linecap="round"/>` +
    `<g transform="translate(160,162) rotate(28)"><path d="M-12,0 h24 q4,0 4,-4 h-32 q0,4 4,4z" fill="${C.red}" ${line(1.8)}/>${person(0, -4, C.blue, .6)}</g>` +
    pines([[30, 128, .8], [70, 130, .9], [560, 226, 1], [590, 230, .8]], C.near) + `<path d="M560,40 v30 M20,140 v26" ${line(3)}/>`,

  // Day 12: river sledging, then soaking in a cedar hot tub above the river.
  'hot-pools': () => sky('dusk') + sun(480, 96, 24) + cloud(120, 44, .8) +
    peak(-30, 260, 120, 50, C.far) + peak(160, 440, 300, 80, C.far2) +
    ridge(`M0,140 q160,-20 300,0 q150,20 300,-10 V240 H0Z`, C.hill2) +
    `<path d="M0,200 q150,-20 300,0 q150,20 300,-4 V240 H0Z" fill="${C.water}" ${line(2.4)}/>` + waves(222) +
    // a hot tub on the bank
    `<g transform="translate(400,170)"><path d="M-56,0 h112 l-6,26 h-100z" fill="${C.rock}" ${line(2.4)}/><path d="M-56,0 h112" stroke="${C.pool}" stroke-width="8"/><path d="M-56,-4 h112 v6 h-112z" fill="${C.pool}" ${line(2)}/>${person(-16, 2, C.hot, .75)}${person(14, 2, C.blue, .75)}</g>` +
    `<g class="steam"><path d="M370,150 q-6,-10 0,-18 q6,-8 0,-16 M410,146 q-6,-10 0,-18 q6,-8 0,-16 M440,150 q-6,-10 0,-18" fill="none" stroke="${C.cream}" stroke-width="2.4" stroke-linecap="round" opacity=".8"/></g>` +
    // river sled
    `<g class="bob"><g transform="translate(150,214)"><path d="M-26,0 q0,-12 12,-12 h32 q8,0 8,10 v4 h-52z" fill="${C.gold}" ${line(2.2)}/>${person(4, -8, C.blue, .7, 'up')}</g></g>` +
    pines([[40, 140, .9], [74, 136, 1], [560, 134, 1]], C.near),

  // Day 13: fly north, Kitekite Falls, then sunset at Piha's Lion Rock.
  piha: () => sky('dusk') + sun(470, 140, 32) + plane(140, 50, .55, -6) + cloud(260, 30, .6) +
    ridge(`M-10,240 L-10,90 q50,-10 90,40 q30,30 60,110Z`, C.near) + fall(46, 108, 178, 12) +
    water(178, '#7cb0b6') + waves(198, 150, 600) +
    // Lion Rock
    ridge(`M250,186 q-10,-50 20,-70 q10,-30 40,-26 q30,6 34,40 q20,20 26,56z`, '#7b6a5a') +
    `<path d="M282,118 q12,-6 22,4" fill="none" ${line(1.8)}/>` +
    `<path d="M0,206 q200,-6 600,10 V240 H0Z" fill="#3d362f" ${line(2.4)}/>` +
    person(470, 214, C.hot, .7) + person(486, 214, C.blue, .7) + birds([[380, 70], [400, 60]]),

  // Day 14: Waitomo Black Abyss: abseil and float under the glowworms.
  glowworms: () => `<rect width="${W}" height="${H}" fill="#1d2430"/>` +
    Array.from({ length: 46 }, (_, i) => { const x = 14 + ((i * 137) % 572), y = 40 + ((i * 59) % 90), r = 1.4 + (i % 3) * .7; return `<g class="twinkle t${i % 3}"><circle cx="${x}" cy="${y}" r="${r * 3}" fill="#8fe3c4" opacity=".18"/><circle cx="${x}" cy="${y}" r="${r}" fill="#c8f7e2"/></g>` }).join('') +
    ridge(`M0,0 H600 V30 q-60,30 -120,10 q-60,30 -130,8 q-70,30 -140,4 q-60,26 -120,6 q-50,20 -90,6Z`, '#2e3441') +
    `<path d="M40,30 v14 M100,36 v10 M180,40 v18 M250,30 v12 M320,36 v16 M400,32 v10 M460,40 v20 M520,30 v12 M560,34 v12" stroke="#8fe3c4" stroke-width="1" opacity=".45"/>` +
    ridge(`M0,240 V150 q60,-20 120,10 q40,20 80,40 V240Z`, '#2e3441') + ridge(`M600,240 V140 q-60,-10 -110,20 q-30,20 -70,40 V240Z`, '#2e3441') +
    `<path d="M150,240 q150,-56 300,0z" fill="#2f5966" ${line(2.4)}/>` +
    `<g class="bob"><g transform="translate(300,214)"><ellipse cx="0" cy="0" rx="30" ry="10" fill="${INK}" stroke="#bfe9d6" stroke-width="1.4"/>${person(0, -4, C.hot, .8)}<circle cx="0" cy="-30" r="3" fill="${C.star}"/></g></g>`,

  // Day 15: kayak to Cathedral Cove, then dig a pool at Hot Water Beach.
  'cathedral-cove': () => sky() + sun(250, 52) + cloud(80, 40, .9) +
    water(150, C.pool) + waves(176, 0, 380) + waves(200, 0, 300, 'lap l2') +
    // the arch: a tall headland with a pointed tunnel right through it
    `<path d="M330,240 L338,120 Q344,70 392,58 Q470,44 560,66 Q600,76 610,90 V240 H560 L540,176 Q520,110 496,108 Q470,110 452,176 L436,240Z" fill="#eadcc2" ${line(2.4)}/>` +
    `<path d="M452,176 Q470,110 496,108 Q520,110 540,176 L560,240 H436Z" fill="${C.pool}" ${line(2)}/>` +
    `<path d="M360,120 q20,-30 60,-40 M520,80 q30,4 50,18 M350,180 q14,-6 30,0 M570,150 q10,4 20,0" fill="none" ${line(1.6)} opacity=".6"/>` +
    `<path d="M370,62 q40,-22 100,-20 q50,0 100,20" fill="none" stroke="${C.near}" stroke-width="9" stroke-linecap="round"/>` +
    pines([[400, 56, .7], [430, 50, .8], [520, 52, .7]], C.near) +
    ridge(`M0,214 q140,-14 300,0 q150,10 300,0 V240 H0Z`, C.sand) +
    `<path d="M70,224 q20,-8 40,0 q-20,8 -40,0z" fill="${C.pool}" ${line(1.8)}/><g class="steam"><path d="M82,214 q-4,-8 0,-14 M96,214 q-4,-8 0,-14" fill="none" stroke="${C.cream}" stroke-width="2" stroke-linecap="round"/></g>` +
    `<path d="M140,226 l12,-24 M146,206 l10,4" ${line(2.4)}/>` +
    kayak(200, 176, C.hot, .9, true),

  // Day 16: the last morning, Auckland's tower, and the flight home.
  home: () => sky() + sun(110, 60) + cloud(380, 50, .9) + cloud(500, 90, .6) +
    // skyline with the tower
    `<path d="M240,180 v-40 h20 v-20 h24 v60 M300,180 v-54 h26 v54 M340,180 v-30 h20 v30 M420,180 v-46 h22 v46" fill="#c9b8d6" ${line(2.2)}/>` +
    `<path d="M384,180 v-82 M376,98 h16 l-2,-10 h-12z M384,88 v-30" fill="${C.cream}" ${line(2.4)}/>` +
    `<ellipse cx="384" cy="104" rx="12" ry="6" fill="${C.cream}" ${line(2.2)}/>` +
    water(180, C.water) + waves(202) + waves(224, 0, 600, 'lap l2') +
    ridge(`M0,186 q60,-30 140,-8 q20,6 30,14 H0Z`, C.hill2) +
    plane(200, 110, .9, -16) + trail(`M60,190 Q120,150 170,124`) +
    `<path d="M520,160 l8,-30 l8,30z" fill="${C.cream}" ${line(1.8)}/><path d="M512,164 q16,6 32,0" ${line(2)} fill="none"/>`,

  // Fallback for a day with no picture yet: a trail into the hills.
  trail: () => sky() + sun(470, 56) + cloud(100, 50, .8) +
    peak(160, 520, 340, 40, C.far) + peak(-20, 260, 120, 80, C.far2) +
    ridge(`M0,170 q150,-40 300,-10 q150,30 300,-16 V240 H0Z`, C.hill) +
    ridge(`M0,210 q160,-20 300,0 q140,16 300,-6 V240 H0Z`, C.hill2) +
    trail(`M120,240 Q220,190 300,186 T470,160`) + hiker(300, 196, C.hot, .8) + hiker(322, 192, C.blue, .75) +
    pines([[40, 210, 1], [70, 214, .8], [560, 196, 1]]),
}

const CSS = `
.drift{animation:drift 28s ease-in-out infinite alternate}
.flow path{animation:flow 1.1s linear infinite}
.twinkle{animation:tw 3.2s ease-in-out infinite}.t1{animation-delay:-1s}.t2{animation-delay:-2.1s}
.bob{animation:bob 3.4s ease-in-out infinite}
.leap{animation:leap 3.8s ease-in-out infinite}.l2{animation-delay:-1.9s}
.lap{animation:lap 4.6s ease-in-out infinite}
.fly{animation:fly 6s ease-in-out infinite}
.steam{animation:steam 3s ease-in-out infinite}
.cable{animation:cable 9s ease-in-out infinite alternate}
.glow{animation:glow 5s ease-in-out infinite}
@keyframes drift{to{transform:translateX(26px)}}
@keyframes flow{to{stroke-dashoffset:-38}}
@keyframes tw{50%{opacity:.25}}
@keyframes bob{50%{transform:translateY(-3px)}}
@keyframes leap{50%{transform:translate(4px,-7px)}}
@keyframes lap{50%{transform:translateX(7px)}}
@keyframes fly{50%{transform:translate(6px,-5px)}}
@keyframes steam{50%{opacity:.25;transform:translateY(-4px)}}
@keyframes cable{to{transform:translate(-60px,11px)}}
@keyframes glow{50%{opacity:.6}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`.replace(/\n/g, '')

const out = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web', 'drawings')
fs.mkdirSync(out, { recursive: true })
for (const [name, draw] of Object.entries(scenes)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><style>${CSS}</style>${draw()}${grain}</svg>\n`
  fs.writeFileSync(path.join(out, `${name}.svg`), svg)
}
console.log(`drew ${Object.keys(scenes).length} scenes to ${out}`)
