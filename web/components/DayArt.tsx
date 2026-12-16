// The day drawings (Parth, 16 Dec 2026). One style for every day: a national park poster, like the
// app's Trail Map theme. Flat layered land, a big soft sun or moon, a limited warm palette, and one
// small character that says what the day is about. Drawn at 400 by 160; the land is darkest at the
// bottom left, where the date and title sit, and the subject sits to the right.
// A day with an image in its Art field shows that image instead (DayArtImage).
import { useId, type ReactNode } from 'react'
import type { Scene } from '../../shared/dayArt'

type Sky = 'day' | 'dusk' | 'night' | 'dawn'
interface Pal { sky: [string, string]; sun: string; far: string; mid: string; near: string; ground: string; water: string; shine: string; snow: string }

const PAL: Record<Sky, Pal> = {
  day: { sky: ['#f7e2b6', '#eec07c'], sun: '#fff1cf', far: '#d7a56f', mid: '#8e9466', near: '#53603f', ground: '#2c2a1d', water: '#5d9893', shine: '#b5dccd', snow: '#fbf3e3' },
  dusk: { sky: ['#f6c886', '#d8724a'], sun: '#ffe3a1', far: '#b8694b', mid: '#7a4a3a', near: '#432c22', ground: '#231812', water: '#8a5a4c', shine: '#f3b77a', snow: '#f8dcc0' },
  night: { sky: ['#1b1f30', '#4d3a48'], sun: '#f6e7c4', far: '#3d3446', mid: '#2c2633', near: '#1e1a23', ground: '#141117', water: '#2b3247', shine: '#7f8db0', snow: '#c9c3d6' },
  dawn: { sky: ['#f5d7b7', '#d99d8f'], sun: '#fff0d6', far: '#b58c8c', mid: '#6f6c6f', near: '#3f3d40', ground: '#232126', water: '#6d8790', shine: '#d9e6e2', snow: '#fbf1ea' },
}

const SKY: Record<Scene, Sky> = {
  plane: 'night', seals: 'dusk', dolphins: 'day', stars: 'night', peaks: 'day', glacier: 'day', canyon: 'day', falls: 'day',
  road: 'day', fiord: 'dawn', rafting: 'day', sledge: 'day', bungy: 'day', pools: 'night', beach: 'dusk', cave: 'night', cove: 'day', city: 'dusk',
}

/** A fixed scatter: the same stars on every render, without a visible pattern. */
const rand = (i: number, seed: number) => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x) }

// Things that recur, so every drawing is built from the same few shapes.
const Pine = ({ x, y, h, c }: { x: number; y: number; h: number; c: string }) => (
  <path d={`M${x} ${y - h} L${x + h * 0.32} ${y} L${x - h * 0.32} ${y} Z`} fill={c} />
)
const Pines = ({ at, y, c, h = 16 }: { at: number[]; y: number; c: string; h?: number }) => <>{at.map((x, i) => <Pine key={i} x={x} y={y} h={h * (0.8 + ((i * 37) % 5) / 10)} c={c} />)}</>
/** A small person: a round head in a helmet, a body, and arms when given. */
const Person = ({ x, y, s = 1, helmet = '#e0743d', body = '#f1e7d6' }: { x: number; y: number; s?: number; helmet?: string; body?: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-4 0 Q-4 -9 0 -9 Q4 -9 4 0 Z" fill={body} />
    <circle cy={-12} r={3.4} fill="#e9c39b" />
    <path d="M-3.8 -12.4 A3.8 3.8 0 0 1 3.8 -12.4 Z" fill={helmet} />
  </g>
)
const Cloud = ({ x, y, s = 1, c, className }: { x: number; y: number; s?: number; c: string; className?: string }) => (
  <g className={className}><path transform={`translate(${x} ${y}) scale(${s})`} d="M0 10 Q0 2 8 3 Q11 -5 20 -2 Q27 -8 33 0 Q42 0 42 10 Z" fill={c} /></g>
)
const Stars = ({ n = 26, seed = 3, maxY = 80 }: { n?: number; seed?: number; maxY?: number }) => (
  <g fill="#fbf1d8">
    {Array.from({ length: n }, (_, i) => {
      const x = rand(i, seed) * 400
      const y = 6 + rand(i + 99, seed) * maxY
      const r = i % 5 === 0 ? 1.4 : 0.8
      return <circle key={i} cx={x} cy={y} r={r} className={i % 3 === 0 ? 'art-twinkle' : undefined} style={{ animationDelay: `${(i % 7) * 0.4}s` }} />
    })}
  </g>
)
/** Light on water: short lines that drift. */
const Shine = ({ y, c, from = 150, to = 400, n = 6 }: { y: number; c: string; from?: number; to?: number; n?: number }) => (
  <g stroke={c} strokeWidth={1.6} strokeLinecap="round" className="art-drift-slow">
    {Array.from({ length: n }, (_, i) => {
      const x = from + ((to - from) / n) * i + ((i * 13) % 11)
      const yy = y + ((i * 7) % 3) * 6
      return <line key={i} x1={x} y1={yy} x2={x + 10 + (i % 3) * 5} y2={yy} opacity={0.7} />
    })}
  </g>
)

function scene(s: Scene, p: Pal): ReactNode {
  switch (s) {
    case 'plane':
      return (
        <>
          <Stars n={34} seed={5} maxY={95} />
          <circle cx={318} cy={48} r={16} fill={p.sun} />
          <Cloud x={40} y={110} s={1.6} c={p.far} className="art-drift" />
          <path d="M0 132 Q40 112 80 126 Q120 104 170 124 Q210 108 250 124 Q300 104 340 122 Q380 110 400 118 L400 160 L0 160 Z" fill={p.mid} />
          <path d="M0 146 Q60 128 120 144 Q190 126 260 144 Q330 130 400 140 L400 160 L0 160 Z" fill={p.near} />
          {/* The dotted line of the route, and the plane on it. */}
          <path d="M150 118 Q230 92 296 72" fill="none" stroke={p.snow} strokeWidth={1.6} strokeDasharray="3 5" opacity={0.6} />
          <g className="art-bob"><g transform="translate(300 70) rotate(-20)">
            <path d="M-26 0 Q-26 -5 -18 -5 L18 -5 Q28 -5 30 0 Q28 5 18 5 L-18 5 Q-26 5 -26 0 Z" fill={p.snow} />
            <path d="M-4 -4 L-14 -20 L-7 -20 L8 -4 Z" fill="#e6b566" />
            <path d="M-4 4 L-14 20 L-7 20 L8 4 Z" fill="#d99a2b" />
            <path d="M-24 -2 L-30 -12 L-25 -12 L-18 -3 Z" fill="#e6b566" />
            <circle cx={21} cy={-1} r={1.6} fill={p.mid} />
            {[8, 2, -4, -10].map((x) => <circle key={x} cx={x} cy={-1} r={1.1} fill={p.mid} />)}
          </g></g>
        </>
      )
    case 'seals':
      return (
        <>
          <circle cx={300} cy={92} r={30} fill={p.sun} />
          <path d="M0 96 L60 70 L110 84 L170 56 L230 88 L250 96 Z" fill={p.far} />
          <rect y={96} width={400} height={64} fill={p.water} />
          <Shine y={104} c={p.shine} from={180} />
          <path d="M0 150 Q30 118 80 126 Q120 112 150 140 L150 160 L0 160 Z" fill={p.ground} />
          {/* Rocks and two seals in the last light. */}
          <path d="M220 160 Q232 124 270 122 Q300 112 330 128 Q372 120 400 132 L400 160 Z" fill={p.near} />
          <g className="art-bob-slow">
            <path d="M262 122 Q270 104 292 106 Q300 100 306 104 Q312 108 306 112 Q300 114 296 112 Q296 122 282 124 Z" fill="#5a4033" />
            <circle cx={303} cy={106} r={1.1} fill="#1b1410" />
            <path d="M270 122 L262 128 L276 124 Z" fill="#5a4033" />
          </g>
          <path d="M334 128 Q340 116 356 116 Q362 112 368 115 Q372 120 366 122 Q362 124 358 123 Q356 130 344 130 Z" fill="#4a3429" />
          <circle cx={365} cy={117} r={1} fill="#1b1410" />
        </>
      )
    case 'dolphins':
      return (
        <>
          <circle cx={92} cy={52} r={22} fill={p.sun} />
          <path d="M0 92 L50 58 L80 72 L130 40 L170 70 L220 52 L270 80 L330 60 L400 86 L400 100 L0 100 Z" fill={p.far} />
          <path d="M120 46 L130 40 L141 50 Z M212 58 L220 52 L229 60 Z" fill={p.snow} />
          <rect y={98} width={400} height={62} fill={p.water} />
          <Shine y={110} c={p.shine} from={20} n={8} />
          <path d="M0 160 L0 136 Q50 126 120 140 Q150 146 170 160 Z" fill={p.ground} opacity={0.85} />
          {/* Two dolphins arcing out of the sea, and their splash. */}
          <g className="art-bob">
            <path d="M232 112 Q246 70 290 74 Q298 66 304 72 Q300 76 298 80 Q312 86 316 96 Q304 90 292 92 Q268 92 252 116 Z" fill="#5e7f8c" />
            <path d="M254 112 Q270 96 292 94 Q276 100 262 116 Z" fill="#cfe2e0" />
            <path d="M228 116 L220 104 L238 110 Z" fill="#5e7f8c" />
            <circle cx={302} cy={84} r={1.3} fill="#1b2328" />
          </g>
          <g className="art-bob-slow">
            <path d="M318 118 Q330 88 362 90 Q368 84 372 88 Q370 92 368 94 Q378 98 382 106 Q372 102 364 104 Q346 104 334 120 Z" fill="#6f8f99" />
            <circle cx={370} cy={98} r={1.1} fill="#1b2328" />
          </g>
          <g fill={p.snow}><circle cx={240} cy={118} r={2.6} /><circle cx={248} cy={113} r={1.8} /><circle cx={326} cy={120} r={2.2} /><circle cx={334} cy={116} r={1.4} /></g>
        </>
      )
    case 'stars':
      return (
        <>
          <path d="M40 0 Q200 60 400 30 L400 50 Q200 80 40 20 Z" fill="#fbe3b8" opacity={0.08} />
          <Stars n={46} seed={2} maxY={90} />
          <path d="M0 104 L60 70 L110 92 L170 58 L230 90 L280 66 L340 94 L400 78 L400 112 L0 112 Z" fill={p.far} />
          <path d="M163 62 L170 58 L177 64 Z M274 70 L280 66 L286 71 Z" fill={p.snow} opacity={0.7} />
          <rect y={110} width={400} height={50} fill={p.water} />
          <Shine y={120} c={p.shine} from={40} n={7} />
          <path d="M0 160 L0 134 Q80 122 160 140 Q200 150 220 160 Z" fill={p.ground} />
          {/* A small stone church on the shore. */}
          <path d="M250 160 Q300 120 400 126 L400 160 Z" fill={p.near} />
          <g transform="translate(318 126)">
            <path d="M-14 0 L-14 -12 L0 -22 L14 -12 L14 0 Z" fill="#6b5a4c" />
            <path d="M-17 -11 L0 -25 L17 -11 L14 -9 L0 -20 L-14 -9 Z" fill="#3a2d24" />
            <rect x={-3} y={-10} width={6} height={10} rx={3} fill="#f6c36b" />
            <path d="M8 -16 L8 -28 M5 -25 L11 -25" stroke="#3a2d24" strokeWidth={1.6} />
          </g>
        </>
      )
    case 'peaks':
      return (
        <>
          <circle cx={120} cy={40} r={18} fill={p.sun} />
          <Cloud x={20} y={28} s={1} c="#fff6e2" className="art-drift" />
          <path d="M140 120 L250 34 L300 76 L330 56 L400 104 L400 130 L140 130 Z" fill={p.far} />
          <path d="M230 52 L250 34 L270 52 L261 48 L254 55 L246 48 L238 55 Z" fill={p.snow} />
          <path d="M318 66 L330 56 L342 66 L335 64 L330 69 L323 64 Z" fill={p.snow} />
          <path d="M0 124 Q80 94 160 118 Q240 98 300 120 Q350 108 400 118 L400 160 L0 160 Z" fill={p.mid} />
          {/* A tarn, a winding track and a walker. */}
          <ellipse cx={300} cy={126} rx={34} ry={5} fill={p.water} />
          <path d="M0 160 L0 138 Q90 124 170 146 Q200 154 216 160 Z" fill={p.ground} />
          <path d="M230 160 Q250 146 236 138 Q224 130 252 124 Q276 120 270 112" fill="none" stroke={p.snow} strokeWidth={1.6} strokeDasharray="3 4" opacity={0.75} />
          <Person x={262} y={116} s={0.9} helmet="#e0743d" body="#7a4a3a" />
          <Pines at={[350, 362, 374, 388]} y={130} c={p.near} />
        </>
      )
    case 'glacier':
      return (
        <>
          <circle cx={90} cy={34} r={16} fill={p.sun} />
          <path d="M170 120 L230 30 L300 24 L370 40 L400 60 L400 130 L170 130 Z" fill={p.far} />
          {/* The glacier hangs from the top of the valley wall; thin falls run off it. */}
          <path d="M222 44 Q262 34 306 30 Q348 36 380 46 Q360 54 330 50 Q300 58 270 52 Q246 58 222 44 Z" fill="#e9f3f2" />
          <path d="M240 50 Q260 54 280 50 L276 58 Q256 60 240 50 Z" fill="#a9d3d6" />
          <g stroke="#e9f3f2" strokeWidth={1.4} className="art-flow">
            <line x1={262} y1={56} x2={262} y2={112} strokeDasharray="6 4" />
            <line x1={300} y1={54} x2={302} y2={108} strokeDasharray="5 5" />
          </g>
          <path d="M0 126 Q60 100 130 120 Q190 104 250 122 Q320 110 400 124 L400 160 L0 160 Z" fill={p.mid} />
          <path d="M210 160 Q250 132 290 140 Q320 146 360 160 Z" fill={p.water} />
          <path d="M0 160 L0 140 Q90 126 170 150 L180 160 Z" fill={p.ground} />
          <Pines at={[196, 206, 340, 352, 364]} y={140} c={p.near} />
        </>
      )
    case 'canyon':
      return (
        <>
          <path d="M120 0 L120 160 L400 160 L400 0 Z" fill="#a8744c" />
          <path d="M180 0 Q200 60 190 160 L220 160 Q232 70 214 0 Z" fill="#8f5f3e" />
          <path d="M140 0 Q170 40 160 80 Q150 120 176 160 L0 160 L0 0 Z" fill={p.near} />
          <path d="M400 0 Q356 30 370 80 Q384 120 352 160 L400 160 Z" fill={p.mid} />
          {/* A waterfall into a green pool, and someone on a rope beside it. */}
          <rect x={268} y={0} width={30} height={138} fill="#d3ece6" opacity={0.95} />
          <g stroke="#9fcfc4" strokeWidth={2} className="art-flow">
            <line x1={276} y1={0} x2={276} y2={138} strokeDasharray="10 8" />
            <line x1={289} y1={0} x2={289} y2={138} strokeDasharray="8 10" />
          </g>
          <ellipse cx={270} cy={146} rx={90} ry={14} fill={p.water} />
          <g fill="#f4ead8" className="art-bob"><circle cx={262} cy={138} r={4} /><circle cx={300} cy={140} r={3.4} /><circle cx={282} cy={142} r={4.4} /></g>
          <line x1={236} y1={0} x2={236} y2={96} stroke="#f1e7d6" strokeWidth={1.2} />
          <g className="art-bob-slow"><Person x={236} y={110} s={1.1} helmet="#e6b566" body="#c25420" /></g>
          <Pines at={[150, 162, 176]} y={22} c={p.ground} h={14} />
        </>
      )
    case 'falls':
      return (
        <>
          <circle cx={70} cy={36} r={16} fill={p.sun} />
          <path d="M0 120 L60 70 L120 96 L190 60 L230 70 L230 130 L0 130 Z" fill={p.far} />
          {/* A tall fall from a cliff into a blue pool, in the bush. */}
          <path d="M220 160 L220 34 Q260 20 300 28 L330 30 Q360 34 400 26 L400 160 Z" fill={p.mid} />
          <path d="M272 30 Q284 26 298 30 L304 132 L266 132 Z" fill="#dff0ea" />
          <g stroke="#a7d4cb" strokeWidth={2} className="art-flow">
            <line x1={278} y1={30} x2={276} y2={130} strokeDasharray="12 8" />
            <line x1={290} y1={30} x2={292} y2={130} strokeDasharray="9 9" />
          </g>
          <ellipse cx={284} cy={142} rx={62} ry={12} fill="#4fa0a8" />
          <Shine y={142} c="#c9ece6" from={240} to={330} n={3} />
          <g fill="#f4ead8" className="art-bob"><circle cx={270} cy={134} r={4} /><circle cx={298} cy={135} r={3.4} /></g>
          <path d="M0 160 L0 132 Q80 118 170 140 Q200 148 214 160 Z" fill={p.ground} />
          <Pines at={[226, 238, 330, 344, 358, 372, 388]} y={60} c={p.near} h={18} />
          <path d="M330 160 Q350 130 372 150 Q384 128 400 142 L400 160 Z" fill={p.near} />
        </>
      )
    case 'road':
      return (
        <>
          <circle cx={330} cy={40} r={18} fill={p.sun} />
          <Cloud x={40} y={26} s={0.9} c="#fff6e2" className="art-drift" />
          <path d="M0 100 L70 50 L120 76 L190 36 L260 82 L320 60 L400 96 L400 120 L0 120 Z" fill={p.far} />
          <path d="M180 42 L190 36 L200 44 L193 42 L188 47 Z" fill={p.snow} />
          <path d="M0 118 Q100 96 200 116 Q300 98 400 112 L400 160 L0 160 Z" fill={p.mid} />
          <path d="M0 160 L0 140 Q90 128 160 148 L170 160 Z" fill={p.ground} />
          {/* A winding road and a little car on it. */}
          <path d="M190 160 Q230 140 300 132 Q360 126 340 116 Q320 108 380 104" fill="none" stroke="#3a3326" strokeWidth={9} strokeLinecap="round" />
          <path d="M190 160 Q230 140 300 132 Q360 126 340 116 Q320 108 380 104" fill="none" stroke="#e6b566" strokeWidth={1.2} strokeDasharray="5 6" />
          <g className="art-bob"><g transform="translate(286 124)">
            <path d="M-13 0 L-13 -7 Q-11 -11 -6 -11 L4 -11 Q8 -11 10 -7 L14 -6 Q16 -5 16 0 Z" fill="#e0743d" />
            <path d="M-7 -10 L-5 -7 L3 -7 L5 -10 Z" fill="#cfe2e0" />
            <circle cx={-7} cy={1} r={3} fill="#1b1410" /><circle cx={9} cy={1} r={3} fill="#1b1410" />
          </g></g>
          <Pines at={[150, 162, 360, 374]} y={124} c={p.near} />
        </>
      )
    case 'fiord':
      return (
        <>
          <circle cx={84} cy={52} r={20} fill={p.sun} />
          {/* A steep peak straight out of the water, low mist, and two kayaks. */}
          <path d="M150 112 L196 58 L214 74 L262 20 L300 74 L330 50 L400 100 L400 112 Z" fill={p.mid} />
          <path d="M251 34 L262 20 L273 34 L266 32 L262 40 L258 32 Z" fill={p.snow} />
          <path d="M0 112 L40 80 L90 100 L150 112 Z" fill={p.far} />
          <rect y={110} width={400} height={50} fill={p.water} />
          <path d="M120 106 Q200 96 280 106 Q340 112 400 104 L400 114 L120 114 Z" fill="#f6ece4" opacity={0.55} className="art-drift-slow" />
          <path d="M150 112 L196 166 L214 150 L262 204 L300 150 L330 174 L400 124 L400 112 Z" fill={p.mid} opacity={0.25} />
          <Shine y={124} c={p.shine} from={20} n={6} />
          <path d="M0 160 L0 138 Q60 130 130 146 L140 160 Z" fill={p.ground} />
          <g className="art-bob">
            <path d="M232 138 Q256 144 282 138 Q258 134 232 138 Z" fill="#e6b566" />
            <Person x={250} y={137} s={0.75} helmet="#2c68b0" body="#c25420" />
            <Person x={264} y={137} s={0.75} helmet="#2c68b0" body="#e0743d" />
            <line x1={242} y1={126} x2={258} y2={136} stroke="#3a2d24" strokeWidth={1.2} />
          </g>
          <g className="art-bob-slow">
            <path d="M310 148 Q330 153 352 148 Q330 144 310 148 Z" fill="#d99a2b" />
            <Person x={330} y={147} s={0.7} helmet="#2c68b0" body="#5f8a82" />
          </g>
        </>
      )
    case 'rafting':
    case 'sledge':
      return (
        <>
          <circle cx={84} cy={32} r={16} fill={p.sun} />
          {/* Gold gorge walls and white water. */}
          <path d="M0 0 L0 110 Q50 96 90 70 Q120 40 130 0 Z" fill={p.far} />
          <path d="M400 0 L400 104 Q340 96 320 60 Q300 30 310 0 Z" fill="#b8814f" />
          <path d="M0 160 L0 110 Q60 100 110 104 Q200 112 300 100 Q360 96 400 104 L400 160 Z" fill={p.water} />
          <g stroke="#f4ead8" strokeWidth={2} strokeLinecap="round" className="art-drift">
            {[[150, 116], [196, 130], [250, 118], [320, 128], [120, 140], [360, 146], [210, 150]].map(([x, y], i) => <path key={i} d={`M${x} ${y} q6 -4 12 0 q6 4 12 0`} fill="none" />)}
          </g>
          <path d="M0 160 L0 140 Q50 132 100 150 L110 160 Z" fill={p.ground} />
          {s === 'rafting' ? (
            <g className="art-bob"><g transform="translate(250 136) rotate(-6)">
              <rect x={-36} y={-6} width={72} height={14} rx={7} fill="#e0743d" />
              <rect x={-30} y={-4} width={60} height={4} rx={2} fill="#c25420" />
              {[-22, -8, 6, 20].map((x, i) => <Person key={x} x={x} y={-4} s={0.85} helmet={i % 2 ? '#e6b566' : '#2c68b0'} body={i % 2 ? '#5f8a82' : '#f1e7d6'} />)}
              <line x1={-26} y1={-12} x2={-40} y2={12} stroke="#3a2d24" strokeWidth={1.4} />
              <line x1={12} y1={-12} x2={2} y2={14} stroke="#3a2d24" strokeWidth={1.4} />
            </g></g>
          ) : (
            <>
              <g className="art-bob"><g transform="translate(236 132) rotate(-8)">
                <rect x={-14} y={-4} width={30} height={9} rx={4} fill="#e0743d" />
                <Person x={0} y={-2} s={0.9} helmet="#e6b566" body="#2c68b0" />
                <path d="M16 2 L24 -2 L24 6 Z" fill="#2c2a1d" />
              </g></g>
              <g className="art-bob-slow"><g transform="translate(300 144) rotate(-4)">
                <rect x={-14} y={-4} width={30} height={9} rx={4} fill="#8fcf7e" />
                <Person x={0} y={-2} s={0.9} helmet="#e6b566" body="#c25420" />
                <path d="M16 2 L24 -2 L24 6 Z" fill="#2c2a1d" />
              </g></g>
            </>
          )}
        </>
      )
    case 'bungy':
      return (
        <>
          <circle cx={340} cy={30} r={16} fill={p.sun} />
          {/* A gorge, a cable car high across it, and a tiny jumper on the cord. */}
          <path d="M0 0 L0 160 L140 160 Q120 110 150 70 Q170 40 160 0 Z" fill={p.near} />
          <path d="M400 30 L400 160 L270 160 Q296 110 270 80 Q256 54 290 30 Z" fill={p.mid} />
          <path d="M0 44 L400 30" stroke="#3a2d24" strokeWidth={1.4} />
          <path d="M0 50 L400 36" stroke="#3a2d24" strokeWidth={1} />
          <g transform="translate(214 38)">
            <rect x={-18} y={0} width={36} height={16} rx={3} fill="#e6b566" />
            <rect x={-14} y={3} width={8} height={6} fill="#f6e7c4" /><rect x={-4} y={3} width={8} height={6} fill="#f6e7c4" /><rect x={6} y={3} width={8} height={6} fill="#f6e7c4" />
            <line x1={0} y1={0} x2={0} y2={-6} stroke="#3a2d24" strokeWidth={1.4} />
          </g>
          <path d="M150 160 Q200 140 270 160 Z" fill={p.water} />
          <g className="art-bounce">
            <line x1={214} y1={54} x2={214} y2={104} stroke="#f1e7d6" strokeWidth={1.2} />
            <g transform="translate(214 112) rotate(180)"><Person x={0} y={-4} s={1} helmet="#e0743d" body="#2c68b0" /></g>
          </g>
          <Pines at={[16, 30, 44, 300, 314]} y={60} c={p.ground} h={14} />
        </>
      )
    case 'pools':
      return (
        <>
          <Stars n={30} seed={7} maxY={70} />
          <circle cx={70} cy={34} r={12} fill={p.sun} />
          <path d="M0 98 L60 60 L110 84 L170 40 L220 62 L270 46 L330 80 L400 64 L400 108 L0 108 Z" fill={p.far} />
          <path d="M160 48 L170 40 L180 50 Z M262 52 L270 46 L278 53 Z" fill={p.snow} opacity={0.7} />
          <rect y={106} width={400} height={54} fill={p.water} />
          <Shine y={116} c={p.shine} from={30} to={220} n={4} />
          <path d="M200 160 L200 128 Q300 116 400 124 L400 160 Z" fill={p.near} />
          {/* Two round wooden tubs with steam, by the water. */}
          {[[262, 132], [330, 128]].map(([x, y], i) => (
            <g key={i}>
              <ellipse cx={x} cy={y + 8} rx={24} ry={9} fill="#6b4f33" />
              <ellipse cx={x} cy={y} rx={24} ry={7} fill="#8a6440" />
              <ellipse cx={x} cy={y} rx={20} ry={5} fill="#6fb3b0" />
              <Person x={x - 6} y={y + 1} s={0.7} helmet="#e9c39b" body="#e9c39b" />
              <g fill="none" stroke="#f4ead8" strokeWidth={1.4} strokeLinecap="round" opacity={0.6} className="art-steam" style={{ animationDelay: `${i * 1.2}s` }}>
                <path d={`M${x - 4} ${y - 8} q-5 -6 0 -12 q5 -6 0 -12`} />
                <path d={`M${x + 8} ${y - 8} q-5 -6 0 -12`} />
              </g>
            </g>
          ))}
          <path d="M0 160 L0 140 Q60 132 130 148 L140 160 Z" fill={p.ground} />
        </>
      )
    case 'beach':
      return (
        <>
          <circle cx={280} cy={96} r={28} fill={p.sun} />
          <rect y={100} width={400} height={60} fill={p.water} />
          <rect x={252} y={104} width={56} height={3} rx={1.5} fill={p.shine} opacity={0.8} />
          <rect x={262} y={111} width={36} height={2.4} rx={1.2} fill={p.shine} opacity={0.6} />
          {/* A big rock on a black sand beach, with surf rolling in. */}
          <path d="M120 130 Q124 90 150 80 Q162 58 186 60 Q206 62 212 82 Q232 88 236 130 Z" fill={p.near} />
          <path d="M150 80 Q160 70 172 72 Q164 78 160 88 Z" fill="#5a4033" />
          <g fill="none" stroke="#f4ead8" strokeWidth={1.8} strokeLinecap="round" opacity={0.85} className="art-drift">
            <path d="M0 128 Q40 122 80 128 Q120 134 160 128" /><path d="M240 132 Q290 126 340 132 Q370 136 400 130" />
          </g>
          <path d="M0 160 L0 138 Q120 128 240 140 Q330 148 400 140 L400 160 Z" fill={p.ground} />
          <Person x={330} y={146} s={0.8} helmet="#e9c39b" body="#e6b566" />
          <Person x={340} y={146} s={0.8} helmet="#e9c39b" body="#c25420" />
        </>
      )
    case 'cave':
      return (
        <>
          <rect width={400} height={160} fill="#14161f" />
          {/* Inside the cave: glowworms on the roof, a dark river, and someone floating on a tube. */}
          <g fill="#9fe6d6">
            {Array.from({ length: 60 }, (_, i) => {
              const x = rand(i, 11) * 400
              const y = 16 + rand(i + 50, 11) * 58 + Math.abs(200 - x) / 14
              return <circle key={i} cx={x} cy={y} r={i % 4 ? 0.9 : 1.6} className={i % 2 ? 'art-twinkle' : undefined} style={{ animationDelay: `${(i % 9) * 0.3}s` }} />
            })}
          </g>
          <path d="M0 0 L400 0 L400 14 Q380 26 370 14 Q350 30 330 12 Q300 24 280 10 Q250 20 230 8 Q200 22 170 10 Q140 26 120 12 Q90 22 70 10 Q40 24 0 12 Z" fill="#0c0d13" />
          <path d="M0 160 L0 120 Q100 112 200 120 Q300 128 400 118 L400 160 Z" fill="#1e2a33" />
          <Shine y={132} c="#4f7f86" from={20} n={7} />
          <path d="M0 160 L0 100 Q20 90 30 110 Q50 96 60 130 L70 160 Z M400 160 L400 96 Q380 90 372 112 Q350 100 340 136 L336 160 Z" fill="#0c0d13" />
          <g className="art-bob"><g transform="translate(244 126)">
            <ellipse rx={18} ry={6} fill="#1b1410" stroke="#3a3326" strokeWidth={4} />
            <Person x={0} y={0} s={1} helmet="#e6b566" body="#2b3247" />
            <path d="M3 -13 L40 -24 L40 -6 Z" fill="#fbe3a6" opacity={0.18} />
            <circle cx={3} cy={-13} r={1.4} fill="#fff6d0" />
          </g></g>
        </>
      )
    case 'cove':
      return (
        <>
          <circle cx={74} cy={34} r={16} fill={p.sun} />
          <Cloud x={120} y={24} s={0.8} c="#fff6e2" className="art-drift" />
          <rect y={96} width={400} height={64} fill="#4f9aa2" />
          <Shine y={108} c="#c9ece6" from={20} n={8} />
          {/* The great arch, a sea stack and a kayak. */}
          <path d="M200 140 L206 80 Q214 46 260 40 Q330 36 352 70 Q366 96 372 140 L336 140 Q334 104 318 96 Q296 86 276 96 Q252 108 250 140 Z" fill="#d2b48c" />
          <path d="M206 80 Q214 46 260 40 Q330 36 352 70 Q300 56 260 58 Q226 62 206 80 Z" fill={p.mid} />
          <path d="M276 96 Q296 86 318 96 Q334 104 336 140 L250 140 Q252 108 276 96 Z" fill="#9ccfc8" opacity={0.6} />
          <path d="M120 130 Q122 102 132 92 Q140 86 146 96 Q152 110 152 130 Z" fill="#c9a77d" />
          <path d="M0 160 L0 140 Q120 130 240 142 Q320 150 400 142 L400 160 Z" fill="#e8d3ac" />
          <path d="M0 160 L0 148 Q60 142 120 152 L130 160 Z" fill={p.ground} opacity={0.6} />
          <g className="art-bob">
            <path d="M64 118 Q86 124 108 118 Q86 114 64 118 Z" fill="#e0743d" />
            <Person x={80} y={117} s={0.7} helmet="#e6b566" body="#2c68b0" />
            <Person x={92} y={117} s={0.7} helmet="#e6b566" body="#f1e7d6" />
          </g>
        </>
      )
    case 'city':
      return (
        <>
          <circle cx={92} cy={70} r={22} fill={p.sun} />
          <rect y={110} width={400} height={50} fill={p.water} />
          <Shine y={120} c={p.shine} from={180} n={6} />
          {/* A harbour city skyline with its tall tower. */}
          <g fill={p.mid}>
            <rect x={180} y={80} width={18} height={32} /><rect x={202} y={70} width={14} height={42} /><rect x={220} y={86} width={20} height={26} />
            <rect x={300} y={76} width={16} height={36} /><rect x={320} y={90} width={24} height={22} /><rect x={350} y={82} width={14} height={30} />
            <path d="M266 112 L266 46 L270 30 L274 46 L274 112 Z" /><ellipse cx={270} cy={50} rx={9} ry={4} />
          </g>
          <path d="M0 160 L0 136 Q120 124 220 140 L240 160 Z" fill={p.ground} />
        </>
      )
  }
}

export function DayArt({ scene: s, className = '', align = 'xMidYMid' }: { scene: Scene; className?: string; align?: 'xMidYMid' | 'xMaxYMid' }) {
  const uid = `art${useId().replace(/[^\w-]/g, '')}`
  const id = (k: string) => `${uid}-${k}`
  const p = PAL[SKY[s]]
  return (
    <svg viewBox="0 0 400 160" preserveAspectRatio={`${align} slice`} aria-hidden="true" data-scene={s} className={`day-art ${className}`}>
      <defs>
        <linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.sky[0]} />
          <stop offset="1" stopColor={p.sky[1]} />
        </linearGradient>
      </defs>
      <rect width={400} height={160} fill={`url(#${id('sky')})`} />
      {scene(s, p)}
    </svg>
  )
}

/** A day's picture: its own image when it has one (a drawing made elsewhere), else its scene. */
export function DayPicture({ art, className = '', align }: { art: { scene: Scene; image: string }; className?: string; align?: 'xMidYMid' | 'xMaxYMid' }) {
  if (art.image) return <img src={art.image} alt="" loading="lazy" className={`size-full object-cover ${align === 'xMaxYMid' ? 'object-right' : ''} ${className}`} />
  return <DayArt scene={art.scene} align={align} className={className} />
}
