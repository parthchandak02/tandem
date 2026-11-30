// One stay over several nights, on a wide screen with day columns side by side: a gold thread joins
// each night's row to the next night's across the gap. Parth asked for it to look hand-drawn (30 Nov
// 2026), so it is one flowing curve with one or two loops, turned into an ink stroke that tapers at
// both ends by perfect-freehand (the library behind tldraw's pen). The rows sit at different heights
// and each column scrolls on its own, so the curve is redrawn on the next frame after any scroll.
// On a phone there is one column, and the night row's own gold stub shows the stay carries on.
import { getStroke } from 'perfect-freehand'
import { useEffect, useRef, type RefObject } from 'react'

const SVG = 'http://www.w3.org/2000/svg'

/** Two or more day columns are showing. */
const columns = (pager: HTMLElement) => {
  const page = pager.firstElementChild as HTMLElement | null
  return !!page && page.offsetWidth > 0 && page.offsetWidth < pager.clientWidth - 1
}

type Pt = [number, number]

/** A smooth curve through the points (Catmull-Rom), sampled finely enough for a pen stroke. */
function smooth(points: Pt[], steps = 10): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)]
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)) as Pt)
    }
  }
  out.push(points[points.length - 1])
  return out
}

/** A loop like a cursive "l": swing out, curl back over itself, carry on. dir is 1 going down, -1 up. */
const loopAt = (x: number, y: number, dir: number, r: number, side: number): Pt[] => [
  [x + side * r * 0.9, y - dir * r * 0.2],
  [x + side * r * 0.4, y + dir * r * 0.9],
  [x - side * r * 0.7, y + dir * r * 0.4],
  [x - side * r * 0.2, y - dir * r * 0.7],
  [x + side * r * 0.6, y + dir * r * 0.3],
]

/** The thread from one night row's edge to the next one's: a gentle sway with one or two loops. */
export function threadPoints(x1: number, y1: number, x2: number, y2: number): Pt[] {
  const d = y2 - y1
  const dir = d >= 0 ? 1 : -1
  const xm = (x1 + x2) / 2
  const span = Math.abs(d)
  const r = Math.min(9, Math.max(6, (x2 - x1) / 2.2))
  const at = (f: number) => y1 + d * f
  if (span < 46) {
    // Nearly level: out, one small loop, in.
    return [[x1, y1], [xm - 3, at(0.1) - dir * 2], ...loopAt(xm, (y1 + y2) / 2, dir || 1, r, 1), [xm + 3, at(0.9)], [x2, y2]]
  }
  const two = span > 150
  return [
    [x1, y1],
    [x1 + (xm - x1) * 0.7, y1 + dir * 3],
    [xm + 2, at(0.12)],
    ...loopAt(xm, at(two ? 0.3 : 0.5), dir, r, 1),
    [xm - 3, at(two ? 0.5 : 0.72)],
    ...(two ? [...loopAt(xm, at(0.7), dir, r * 0.85, -1), [xm + 2, at(0.86)] as Pt] : []),
    [x2 - (x2 - xm) * 0.7, y2 - dir * 3],
    [x2, y2],
  ]
}

/** perfect-freehand's outline as an SVG path, the way its own docs draw it. */
function outline(points: Pt[]): string {
  const stroke = getStroke(points, { size: 2.8, thinning: 0.45, smoothing: 0.6, streamline: 0.35, simulatePressure: true, start: { taper: 10, cap: true }, end: { taper: 10, cap: true } })
  if (stroke.length < 4) return ''
  const avg = (a: number, b: number) => (a + b) / 2
  let d = `M${stroke[0][0].toFixed(1)},${stroke[0][1].toFixed(1)} Q`
  for (let i = 0; i < stroke.length; i++) {
    const [x0, y0] = stroke[i]
    const [x1, y1] = stroke[(i + 1) % stroke.length]
    d += `${x0.toFixed(1)},${y0.toFixed(1)} ${avg(x0, x1).toFixed(1)},${avg(y0, y1).toFixed(1)} `
  }
  return `${d}Z`
}

export function NightThreads({ pager, version }: { pager: RefObject<HTMLElement | null>; version: unknown }) {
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
    // Reads a few rows and writes path data straight to the SVG: no React, no re-render.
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
          if (!ra.height || !rb.height) continue
          const key = `${a.dataset.night}-${a.dataset.nightAt}`
          let path = paths.get(key)
          if (!path) {
            path = document.createElementNS(SVG, 'path')
            path.setAttribute('fill', 'var(--sun)')
            path.dataset.thread = 'stroke'
            canvas.appendChild(path)
            paths.set(key, path)
          }
          const pts = threadPoints(ra.right - origin.left, ra.top + ra.height / 2 - origin.top, rb.left - origin.left, rb.top + rb.height / 2 - origin.top)
          path.setAttribute('d', outline(smooth(pts)))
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
  return <svg ref={svg} data-threads aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] size-full overflow-hidden" />
}
