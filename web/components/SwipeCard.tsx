// A physical card: it follows the finger, tilts, shows a stamp, and flies off when let go past the
// edge. Vertical movement is left to the browser, so a long card still scrolls.
import { forwardRef, useImperativeHandle, useRef, type ReactNode } from 'react'

export type Dir = 'left' | 'right'
export interface SwipeHandle {
  fling: (dir: Dir) => void
}
interface Props {
  onSwipe: (dir: Dir) => void
  can?: (dir: Dir) => boolean
  leftLabel?: string
  rightLabel?: string
  className?: string
  children: ReactNode
}

const FAR = 90
const QUICK = 0.6
const FLY_MS = 280
const clamp = (n: number) => Math.min(Math.max(n, 0), 1)

export const SwipeCard = forwardRef<SwipeHandle, Props>(function SwipeCard({ onSwipe, can = () => true, leftLabel, rightLabel, className = '', children }, ref) {
  const card = useRef<HTMLDivElement>(null)
  const left = useRef<HTMLSpanElement>(null)
  const right = useRef<HTMLSpanElement>(null)
  const drag = useRef<{ x: number; y: number; at: number; id: number; moving: boolean } | null>(null)

  const place = (dx: number) => {
    if (!card.current) return
    card.current.style.transform = `translateX(${dx}px) rotate(${dx / 24}deg)`
    if (right.current) right.current.style.opacity = String(clamp(dx / FAR))
    if (left.current) left.current.style.opacity = String(clamp(-dx / FAR))
  }
  const reset = () => {
    const el = card.current
    if (!el) return
    el.style.transition = ''
    el.style.transform = ''
    el.style.opacity = ''
    if (left.current) left.current.style.opacity = '0'
    if (right.current) right.current.style.opacity = '0'
  }
  const springBack = () => {
    if (!card.current) return
    card.current.style.transition = 'transform .32s cubic-bezier(.3,1.4,.5,1)'
    place(0)
    setTimeout(reset, 340)
  }
  const fling = (dir: Dir) => {
    const el = card.current
    if (!el || !can(dir)) return springBack()
    const sign = dir === 'right' ? 1 : -1
    if (right.current) right.current.style.opacity = dir === 'right' ? '1' : '0'
    if (left.current) left.current.style.opacity = dir === 'left' ? '1' : '0'
    el.style.transition = `transform ${FLY_MS}ms cubic-bezier(.3,.6,.5,1), opacity ${FLY_MS}ms ease-in`
    el.style.transform = `translateX(${sign * (innerWidth + 240)}px) rotate(${sign * 18}deg)`
    el.style.opacity = '0.4'
    setTimeout(() => {
      onSwipe(dir)
      reset()
    }, FLY_MS)
  }
  useImperativeHandle(ref, () => ({ fling }))

  return (
    <div
      ref={card}
      className={`relative origin-[50%_120%] touch-pan-y ${className}`}
      onPointerDown={(e) => {
        if (e.button === 0 && !(e.target as HTMLElement).closest('input,textarea,select')) drag.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId, moving: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dx = e.clientX - d.x
        if (!d.moving) {
          if (Math.abs(e.clientY - d.y) > 10) drag.current = null
          if (Math.abs(dx) < 10 || !drag.current) return
          d.moving = true
          card.current?.setPointerCapture(d.id)
        }
        place(dx)
      }}
      onPointerUp={(e) => {
        const d = drag.current
        drag.current = null
        if (!d?.moving) return
        const dx = e.clientX - d.x
        const speed = Math.abs(dx) / Math.max(e.timeStamp - d.at, 1)
        if (Math.abs(dx) > FAR || (speed > QUICK && Math.abs(dx) > 30)) fling(dx > 0 ? 'right' : 'left')
        else springBack()
      }}
      onPointerCancel={() => {
        drag.current = null
        springBack()
      }}
    >
      {rightLabel && <span ref={right} aria-hidden className="pointer-events-none absolute top-5 left-5 z-10 -rotate-12 rounded-md border-4 border-teal bg-card/80 px-3 py-0.5 text-2xl font-extrabold tracking-wide text-teal uppercase opacity-0">{rightLabel}</span>}
      {leftLabel && <span ref={left} aria-hidden className="pointer-events-none absolute top-5 right-5 z-10 rotate-12 rounded-md border-4 border-hot bg-card/80 px-3 py-0.5 text-2xl font-extrabold tracking-wide text-hot uppercase opacity-0">{leftLabel}</span>}
      {children}
    </div>
  )
})
