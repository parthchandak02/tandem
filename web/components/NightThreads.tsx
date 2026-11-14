// One stay over several nights: a dashed line joins each night's row to the next night's, across
// the gap between day columns. The rows sit at different heights (the expanded day is spaced by the
// clock), so the line is drawn over the pager and redrawn whenever anything moves: swiping the days,
// scrolling a day, resizing. On a phone the next night is off screen, so the line runs off the edge.
import { useEffect, useRef, useState, type RefObject } from 'react'

interface Thread { key: string; d: string }

/** Night rows mark themselves with data-night (the stay) and data-night-at (the day's position). */
function measure(pager: HTMLElement, box: HTMLElement): Thread[] {
  const origin = box.getBoundingClientRect()
  const rows = [...pager.querySelectorAll<HTMLElement>('[data-night]')]
    .filter((el) => el.getClientRects().length)
    .map((el) => ({ stay: el.dataset.night!, at: Number(el.dataset.nightAt), r: el.getBoundingClientRect() }))
    .sort((a, b) => a.at - b.at)
  const out: Thread[] = []
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i]
    const b = rows[i + 1]
    if (a.stay !== b.stay || b.at !== a.at + 1) continue
    const x1 = a.r.right - origin.left
    const y1 = a.r.top + a.r.height / 2 - origin.top
    const x2 = b.r.left - origin.left
    const y2 = b.r.top + b.r.height / 2 - origin.top
    // A gentle S between the two rows; flat when they line up.
    const pull = Math.max(16, (x2 - x1) / 2)
    out.push({ key: `${a.stay}-${a.at}`, d: `M${x1},${y1} C${x1 + pull},${y1} ${x2 - pull},${y2} ${x2},${y2}` })
  }
  return out
}

export function NightThreads({ pager, version }: { pager: RefObject<HTMLElement | null>; version: unknown }) {
  const box = useRef<HTMLDivElement>(null)
  const [threads, setThreads] = useState<Thread[]>([])
  useEffect(() => {
    const el = pager.current
    if (!el || !box.current) return
    let frame = 0
    const draw = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => box.current && setThreads(measure(el, box.current)))
    }
    draw()
    // Scroll doesn't bubble, so listening while capturing catches every day's own scrolling too.
    el.addEventListener('scroll', draw, { capture: true, passive: true })
    const seen = new ResizeObserver(draw)
    seen.observe(el)
    for (const page of el.children) seen.observe(page)
    // Rows grow and move as plans change or load, and while a plan is dragged into a new order.
    const changes = new MutationObserver(draw)
    changes.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] })
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('scroll', draw, { capture: true })
      seen.disconnect()
      changes.disconnect()
    }
  }, [pager, version])
  return (
    <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
      <svg className="size-full">
        {threads.map((t) => <path key={t.key} d={t.d} fill="none" stroke="var(--teal)" strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round" />)}
      </svg>
    </div>
  )
}
