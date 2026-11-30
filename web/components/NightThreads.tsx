// One stay over several nights, on a wide screen with day columns side by side: a looping gold thread
// (Parth, 29 Nov 2026; it was a dashed line) joins each night's row to the next night's across the gap. The rows sit at different heights and each
// column scrolls on its own, so the line is drawn over the pager and moved as things scroll.
// On a phone there is one column, and the night row's own stub (pure CSS, so it scrolls with the
// row at full speed) shows the stay carries on; this overlay stays switched off there.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { createPortal } from 'react-dom'

const SVG = 'http://www.w3.org/2000/svg'

/** Two or more day columns are showing. */
const columns = (pager: HTMLElement) => {
  const page = pager.firstElementChild as HTMLElement | null
  return !!page && page.offsetWidth > 0 && page.offsetWidth < pager.clientWidth - 1
}

/** The older way, for browsers without scroll timelines: redraws the line as things scroll. */
function LegacyThreads({ pager, version }: { pager: RefObject<HTMLElement | null>; version: unknown }) {
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const el = pager.current
    const canvas = svg.current
    if (!el || !canvas) return
    let rows: HTMLElement[] = []
    const paths = new Map<string, SVGPathElement>()
    let frame = 0
    let on = false

    const collect = () => {
      rows = [...el.querySelectorAll<HTMLElement>('[data-night]')].sort((a, b) => Number(a.dataset.nightAt) - Number(b.dataset.nightAt))
    }
    // Reads a handful of rows and writes path data straight to the SVG: no React, no re-render.
    const draw = () => {
      frame = 0
      const used = new Set<string>()
      if (on) {
        const origin = canvas.getBoundingClientRect()
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i]
          const b = rows[i + 1]
          if (a.dataset.night !== b.dataset.night || Number(b.dataset.nightAt) !== Number(a.dataset.nightAt) + 1) continue
          const ra = a.getBoundingClientRect()
          const rb = b.getBoundingClientRect()
          const x1 = ra.right - origin.left
          const y1 = ra.top + ra.height / 2 - origin.top
          const x2 = rb.left - origin.left
          const y2 = rb.top + rb.height / 2 - origin.top
          const pull = Math.max(16, (x2 - x1) / 2)
          const key = `${a.dataset.night}-${a.dataset.nightAt}`
          let path = paths.get(key)
          if (!path) {
            path = document.createElementNS(SVG, 'path')
            path.setAttribute('fill', 'none')
            path.setAttribute('stroke', 'var(--sun)')
            path.setAttribute('stroke-width', '2')
            path.setAttribute('stroke-linecap', 'round')
            canvas.appendChild(path)
            paths.set(key, path)
          }
          path.setAttribute('d', `M${x1},${y1} C${x1 + pull},${y1} ${x2 - pull},${y2} ${x2},${y2}`)
          used.add(key)
        }
      }
      for (const [key, path] of paths) {
        if (!used.has(key)) {
          path.remove()
          paths.delete(key)
        }
      }
    }
    const schedule = () => {
      if (on && !frame) frame = requestAnimationFrame(draw)
    }
    // Switches on and off with the layout, and re-reads the rows when the days change.
    const refresh = () => {
      on = columns(el)
      collect()
      cancelAnimationFrame(frame)
      draw()
    }

    refresh()
    el.addEventListener('scroll', schedule, { capture: true, passive: true })
    const resized = new ResizeObserver(refresh)
    resized.observe(el)
    for (const page of el.children) resized.observe(page)
    const changed = new MutationObserver(refresh)
    changed.observe(el, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('scroll', schedule, { capture: true })
      resized.disconnect()
      changed.disconnect()
      for (const path of paths.values()) path.remove()
    }
  }, [pager, version])
  return <svg ref={svg} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] size-full overflow-hidden" />
}

// The lag-free way. Each day column is a named scroll timeline, and every piece of the line is a
// scroll-driven animation: the browser moves it on the same thread as the scrolling itself, so it
// stays glued to the rows while either column scrolls, and no code runs during the scroll. The
// pieces sit inside the pager's scroll area, so swiping between days moves them natively too.
// Code only measures when the layout changes. The vertical piece has to follow two columns at
// once: it is a long dashed line that follows one column, clipped by a box that follows the other.
const SUPPORTED = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()')
const FAR = 20_000

interface Link { key: string; a: number; b: number; x1: number; x2: number; y1: number; y2: number; maxA: number; maxB: number }

const follow = (column: number, max: number, undo = false): CSSProperties => ({
  animationName: undo ? 'thread-undo' : 'thread-follow',
  animationDuration: 'auto',
  animationTimingFunction: 'linear',
  animationFillMode: 'both',
  animationTimeline: `--nt-${column}`,
  ['--max' as string]: `${max}px`,
} as CSSProperties)

function measure(pager: HTMLElement): Link[] {
  const cols = [...pager.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.tagName === 'SECTION')
  // Name each column's scroll as a timeline, and let the whole pager see the names.
  cols.forEach((c, i) => { c.style.setProperty('scroll-timeline', `--nt-${i} block`) })
  pager.style.setProperty('timeline-scope', cols.map((_, i) => `--nt-${i}`).join(', '))
  const origin = pager.getBoundingClientRect()
  const rows = [...pager.querySelectorAll<HTMLElement>('[data-night]')].filter((el) => el.getClientRects().length)
    .sort((x, y) => Number(x.dataset.nightAt) - Number(y.dataset.nightAt))
  const out: Link[] = []
  for (let i = 0; i < rows.length - 1; i++) {
    const ra = rows[i]
    const rb = rows[i + 1]
    if (ra.dataset.night !== rb.dataset.night || Number(rb.dataset.nightAt) !== Number(ra.dataset.nightAt) + 1) continue
    const ca = ra.closest('section') as HTMLElement | null
    const cb = rb.closest('section') as HTMLElement | null
    if (!ca || !cb) continue
    const a = cols.indexOf(ca)
    const b = cols.indexOf(cb)
    const A = ra.getBoundingClientRect()
    const B = rb.getBoundingClientRect()
    // Positions in the pager's scroll area, as if both columns were scrolled to the top.
    out.push({
      key: `${ra.dataset.night}-${ra.dataset.nightAt}`,
      a, b,
      x1: A.right - origin.left + pager.scrollLeft,
      x2: B.left - origin.left + pager.scrollLeft,
      y1: A.top + A.height / 2 - origin.top + ca.scrollTop,
      y2: B.top + B.height / 2 - origin.top + cb.scrollTop,
      maxA: Math.max(0, ca.scrollHeight - ca.clientHeight),
      maxB: Math.max(0, cb.scrollHeight - cb.clientHeight),
    })
  }
  return out
}

const stub = 'pointer-events-none absolute h-[2px] rounded-full bg-sun'
/** The vertical run is a plain gold line with one hand-drawn loop near each night (two at most, one
 * when the nights are close; Parth, 30 Nov 2026: a whole coil of loops was too many). */
const LOOP_W = 16
const LOOP_H = 22
const LOOP_PATH = 'M8 0 C 15 4, 15 12, 8 13 C 1 14, 1 7, 8 9 C 15 11, 14 18, 8 22'

/** One loop, on a patch of page colour so the straight line doesn't show through it. */
function Loop({ x, y, column, max }: { x: number; y: number; column: number; max: number }) {
  return (
    <svg data-thread="loop" width={LOOP_W} height={LOOP_H} viewBox={`0 0 ${LOOP_W} ${LOOP_H}`} className="pointer-events-none absolute" style={{ left: x - LOOP_W / 2, top: y, ...follow(column, max) }}>
      <rect x={4} y={1} width={8} height={LOOP_H - 2} fill="var(--paper)" />
      <path d={LOOP_PATH} fill="none" stroke="var(--sun)" strokeWidth={2} strokeLinecap="round" />
    </svg>
  )
}

// A loop just inside the run at each night, each moving with its own column; one when they're close.
const loops = (l: Link, xm: number) => {
  const gap = Math.abs(l.y2 - l.y1)
  // Rows at nearly the same height: one loop centred between them.
  if (gap < LOOP_H + 6) return <Loop x={xm} y={(l.y1 + l.y2) / 2 - LOOP_H / 2} column={l.a} max={l.maxA} />
  const down = l.y2 > l.y1
  const near = (y: number, toward: boolean) => (toward ? y + 6 : y - 6 - LOOP_H)
  if (gap < 3 * LOOP_H) return <Loop x={xm} y={near(l.y1, down)} column={l.a} max={l.maxA} />
  return (
    <>
      <Loop x={xm} y={near(l.y1, down)} column={l.a} max={l.maxA} />
      <Loop x={xm} y={near(l.y2, !down)} column={l.b} max={l.maxB} />
    </>
  )
}

function Piece({ l }: { l: Link }) {
  const xm = Math.round((l.x1 + l.x2) / 2)
  // The vertical piece, drawn twice: once for the line running down to the next night, once for up.
  // Each is a line that follows one column, inside a box that follows the other and cuts it off at
  // the other row, so only the part between the two rows shows.
  const between = (lineCol: number, lineMax: number, lineY: number, boxCol: number, boxMax: number, boxY: number) => (
    <div className="pointer-events-none absolute overflow-hidden" style={{ left: xm - LOOP_W / 2, width: LOOP_W, top: -FAR, height: boxY + FAR, ...follow(boxCol, boxMax) }}>
      <div className="absolute inset-0" style={follow(boxCol, boxMax, true)}>
        <div className="absolute inset-0" style={follow(lineCol, lineMax)}>
          <div className="night-line pointer-events-none absolute w-[2px] bg-sun" style={{ left: LOOP_W / 2 - 1, top: lineY + FAR, height: FAR * 2 }} />
        </div>
      </div>
    </div>
  )
  return (
    <>
      <div data-thread="stub" className={stub} style={{ left: l.x1, top: l.y1 - 1, width: xm - l.x1, ...follow(l.a, l.maxA) }} />
      <div data-thread="stub" className={stub} style={{ left: xm, top: l.y2 - 1, width: l.x2 - xm, ...follow(l.b, l.maxB) }} />
      {between(l.a, l.maxA, l.y1, l.b, l.maxB, l.y2)}
      {between(l.b, l.maxB, l.y2, l.a, l.maxA, l.y1)}
      {loops(l, xm)}
    </>
  )
}

function ScrollThreads({ pager, version }: { pager: RefObject<HTMLElement | null>; version: unknown }) {
  const [links, setLinks] = useState<Link[]>([])
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const el = pager.current
    if (!el) return
    setHost(el)
    let frame = 0
    const refresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setLinks(columns(el) ? measure(el) : []))
    }
    refresh()
    const resized = new ResizeObserver(refresh)
    resized.observe(el)
    for (const page of el.children) resized.observe(page)
    // Only when plans are added, moved or removed; never while scrolling.
    const changed = new MutationObserver((records) => {
      if (records.some((r) => !(r.target as HTMLElement).closest?.('[data-threads]'))) refresh()
    })
    changed.observe(el, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
      changed.disconnect()
    }
  }, [pager, version])
  if (!host || !links.length) return null
  return createPortal(
    <div data-threads aria-hidden="true" className="pointer-events-none absolute top-0 left-0 z-[1] h-full">
      {links.map((l) => <Piece key={l.key} l={l} />)}
    </div>,
    host,
  )
}

export function NightThreads(props: { pager: RefObject<HTMLElement | null>; version: unknown }) {
  return SUPPORTED ? <ScrollThreads {...props} /> : <LegacyThreads {...props} />
}
