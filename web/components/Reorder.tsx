// A list you can put in your own order: hold the handle and drag, or use the arrow keys on it.
// The rest of the row stays free for taps and for scrolling. A row that can't move has no handle.
import { useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Reorder<T extends { id: string }>({ items, label, canMove = () => true, onOrder, render, header, footer }: {
  items: T[]
  label: (item: T) => string
  canMove?: (item: T) => boolean
  onOrder: (next: T[]) => void
  render: (item: T, handle: ReactNode) => ReactNode
  /** A first row that stays put, like the plans already done. */
  header?: ReactNode
  /** A last row that stays put, like where you sleep that night. */
  footer?: ReactNode
}) {
  const list = useRef<HTMLUListElement>(null)
  const drag = useRef<{ from: number; to: number; y: number; tops: number[]; heights: number[] } | null>(null)
  const rows = () => ([...(list.current?.children ?? [])] as HTMLElement[]).filter((el) => !el.dataset.fixed)

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return
    const next = [...items]
    next.splice(to, 0, ...next.splice(from, 1))
    onOrder(next)
  }

  const place = (dy: number) => {
    const d = drag.current
    if (!d) return
    const middle = d.tops[d.from] + dy + d.heights[d.from] / 2
    d.to = d.tops.filter((top, i) => i !== d.from && top + d.heights[i] / 2 < middle).length
    rows().forEach((el, i) => {
      if (i === d.from) {
        el.style.transform = `translateY(${dy}px)`
        return
      }
      const shift = d.from < d.to && i > d.from && i <= d.to ? -d.heights[d.from] : d.from > d.to && i >= d.to && i < d.from ? d.heights[d.from] : 0
      el.style.transition = 'transform .18s ease'
      el.style.transform = shift ? `translateY(${shift}px)` : ''
    })
  }
  const end = () => {
    const d = drag.current
    drag.current = null
    rows().forEach((el) => {
      el.style.transition = ''
      el.style.transform = ''
      el.classList.remove('dragging')
    })
    if (d) move(d.from, d.to)
  }

  const handle = (item: T, index: number) => (
    <button
      aria-label={`Move ${label(item)}`}
      data-edit className="drag-handle press flex w-11 shrink-0 cursor-grab touch-none items-center justify-center text-muted"
      onPointerDown={(e) => {
        const els = rows()
        drag.current = { from: index, to: index, y: e.clientY, tops: els.map((el) => el.offsetTop), heights: els.map((el) => el.offsetHeight) }
        els[index].classList.add('dragging')
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => drag.current && place(e.clientY - drag.current.y)}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          move(index, index + (e.key === 'ArrowUp' ? -1 : 1))
        }
      }}
    >
      <Icon name="grip" size={18} />
    </button>
  )

  return <ul ref={list} className="shadow-card rounded-card bg-card">{header}{items.map((item, i) => render(item, canMove(item) ? handle(item, i) : null))}{footer}</ul>
}
