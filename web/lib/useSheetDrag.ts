// Dragging the day's sheet over the map: up for the whole day, down for the map, sideways for
// another day. It works from anywhere on the sheet, and the list only scrolls once the sheet is
// fully open. It listens to touches directly, because an iPhone takes a pointer away as soon as it
// decides a finger is scrolling.
import { useEffect, useRef, type RefObject } from 'react'

export type Snap = 'peek' | 'half' | 'tall'
export type Heights = Record<Snap, number>

/** How far a sideways swipe must go to change the day. */
const SIDE = 60
/** Faster than this, in px per ms, is a flick: it goes on to the next stop that way. */
const FLICK = 0.35

/** Where the sheet settles, from how much of it shows and how fast it was moving (up is positive). */
export function settle(heights: Heights, shown: number, speed: number): Snap {
  const stops = (['peek', 'half', 'tall'] as const).filter((s, i, all) => i === 0 || heights[s] > heights[all[i - 1]])
  if (speed > FLICK) return stops.find((s) => heights[s] > shown + 1) ?? stops[stops.length - 1]
  if (speed < -FLICK) return [...stops].reverse().find((s) => heights[s] < shown - 1) ?? stops[0]
  return stops.reduce((best, s) => (Math.abs(heights[s] - shown) < Math.abs(heights[best] - shown) ? s : best))
}

interface Options {
  /** False when the sheet is docked on a wide screen: only sideways swipes count. */
  slides: boolean
  heights: Heights
  snap: Snap
  onSnap: (snap: Snap) => void
  /** 1 for the next day, -1 for the one before. */
  onSide: (step: 1 | -1) => void
}

export function useSheetDrag(sheet: RefObject<HTMLElement | null>, header: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>, mounted: boolean, options: Options) {
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    const el = sheet.current
    if (!el || !mounted) return
    let drag: { x: number; y: number; base: number; mode: '' | 'sheet' | 'side' | 'scroll'; last: { y: number; at: number }[] } | null = null

    const start = (x: number, y: number, at: number) => {
      // Read from the screen, so a sheet caught while it is still moving doesn't jump.
      drag = { x, y, base: new DOMMatrixReadOnly(getComputedStyle(el).transform).m42, mode: '', last: [{ y, at }] }
    }
    /** True when this move belongs to the sheet, so the page must not scroll with it. */
    const move = (x: number, y: number, at: number): boolean => {
      if (!drag) return false
      const { heights, snap, slides } = latest.current
      const dx = x - drag.x, dy = y - drag.y
      if (!drag.mode) {
        const wants = slides && (dy < 0 ? snap !== 'tall' : (body.current?.scrollTop ?? 0) <= 0)
        const vertical = Math.abs(dy) >= Math.abs(dx)
        // An iPhone decides on the first move whether it's a scroll, so that one is claimed already.
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return vertical && wants
        drag.mode = !vertical ? 'side' : wants ? 'sheet' : 'scroll'
        if (drag.mode === 'sheet') el.style.transition = 'none'
      }
      if (drag.mode !== 'sheet') return false
      drag.last = [...drag.last.filter((p) => at - p.at < 120), { y, at }]
      el.style.transform = `translateY(${Math.min(Math.max(drag.base + dy, 0), heights.tall - heights.peek)}px)`
      return true
    }
    const end = (x: number, y: number, at: number, cancelled = false) => {
      const d = drag
      drag = null
      if (!d) return
      const { heights, onSnap, onSide } = latest.current
      const dx = x - d.x, dy = y - d.y
      if (d.mode === 'side' && !cancelled && Math.abs(dx) >= SIDE && Math.abs(dx) >= Math.abs(dy) * 2) onSide(dx < 0 ? 1 : -1)
      if (d.mode !== 'sheet') return
      // The speed of the last stretch of the drag, or none if the finger stopped before letting go.
      const from = d.last[0], to = d.last[d.last.length - 1]
      const speed = cancelled || at - to.at > 100 ? 0 : (from.y - to.y) / Math.max(to.at - from.at, 1)
      const top = Math.min(Math.max(d.base + dy, 0), heights.tall - heights.peek)
      const next = settle(heights, heights.tall - top, speed)
      el.style.transition = ''
      // Set here and not left to React, which writes nothing when the sheet settles where it began.
      el.style.transform = `translateY(${heights.tall - heights[next]}px)`
      onSnap(next)
    }

    const touchStart = (e: TouchEvent) => { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) }
    const touchMove = (e: TouchEvent) => { if (move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault() }
    const touchEnd = (e: TouchEvent) => { const t = e.changedTouches[0]; end(t.clientX, t.clientY, e.timeStamp, e.type === 'touchcancel') }
    // A mouse drags by the top of the sheet only, since the rest is for clicking.
    const mouseDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      start(e.clientX, e.clientY, e.timeStamp)
      const go = (m: PointerEvent) => void move(m.clientX, m.clientY, m.timeStamp)
      const stop = (u: PointerEvent) => {
        removeEventListener('pointermove', go)
        removeEventListener('pointerup', stop)
        // Letting go of a drag over a button isn't a click on it.
        if (drag?.mode) {
          const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault() }
          addEventListener('click', swallow, { capture: true, once: true })
          setTimeout(() => removeEventListener('click', swallow, true))
        }
        end(u.clientX, u.clientY, u.timeStamp)
      }
      addEventListener('pointermove', go)
      addEventListener('pointerup', stop)
    }
    const head = header.current
    el.addEventListener('touchstart', touchStart, { passive: true })
    el.addEventListener('touchmove', touchMove, { passive: false })
    el.addEventListener('touchend', touchEnd)
    el.addEventListener('touchcancel', touchEnd)
    head?.addEventListener('pointerdown', mouseDown)
    return () => {
      el.removeEventListener('touchstart', touchStart)
      el.removeEventListener('touchmove', touchMove)
      el.removeEventListener('touchend', touchEnd)
      el.removeEventListener('touchcancel', touchEnd)
      head?.removeEventListener('pointerdown', mouseDown)
    }
  }, [mounted, sheet, header, body])
}
