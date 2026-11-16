// One stay over several nights, on a wide screen with day columns side by side: a dashed line joins
// each night's row to the next night's across the gap. The rows sit at different heights and each
// column scrolls on its own, so the line is drawn over the pager and moved as things scroll.
// On a phone there is one column, and the night row's own stub (pure CSS, so it scrolls with the
// row at full speed) shows the stay carries on; this overlay stays switched off there.
import { useEffect, useRef, type RefObject } from 'react'

const SVG = 'http://www.w3.org/2000/svg'

/** Two or more day columns are showing. */
const columns = (pager: HTMLElement) => {
  const page = pager.firstElementChild as HTMLElement | null
  return !!page && page.offsetWidth > 0 && page.offsetWidth < pager.clientWidth - 1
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
            path.setAttribute('stroke', 'var(--quiet)')
            path.setAttribute('stroke-width', '2')
            path.setAttribute('stroke-dasharray', '5 5')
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
