// A day as a calendar: each timed plan sits at its time and is as tall as it is long, so the big
// thing of the day is the big card and free time shows as space. Plans with no time sit above.
// Every plan keeps the same view-transition name as in the list, so switching views moves each
// card to its new place instead of swapping the whole screen.
import { mixOf } from '../../shared/balance'
import { DEFAULT_MINUTES } from '../../shared/format'
import { clock } from '../../shared/time'
import type { Day, Item, Trip } from '../../shared/trip'
import { planState } from '../../shared/status'
import { MIX_COLOR } from './Balance'
import { Icon } from './Icon'
import { NightRow, PLAN_ICON as KIND_ICON, StateCircle } from './ItemRow'

const PX_PER_HOUR = 52
/** Short plans still get room for a title and a 44 pt tap target. */
const MIN_PX = 44

const minutes = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

interface Placed { item: Item; start: number; end: number; col: number; cols: number }

/** Lays out timed plans; plans that overlap share the width side by side. */
function place(items: Item[]): Placed[] {
  const timed = items
    .map((item) => {
      const start = minutes(item.start)
      if (start === null) return null
      let end = minutes(item.end) ?? start + (DEFAULT_MINUTES[item.kind] ?? 60)
      if (end <= start) end = 24 * 60 // runs past midnight, like an overnight flight
      return { item, start, end, col: 0, cols: 1 }
    })
    .filter((p): p is Placed => p !== null)
    .sort((a, b) => a.start - b.start || b.end - a.end)
  let group: Placed[] = []
  let groupEnd = -1
  const close = () => {
    const cols = Math.max(1, ...group.map((p) => p.col + 1))
    for (const p of group) p.cols = cols
    group = []
  }
  for (const p of timed) {
    if (p.start >= groupEnd) {
      close()
      groupEnd = -1
    }
    const taken = new Set(group.filter((q) => q.end > p.start).map((q) => q.col))
    let col = 0
    while (taken.has(col)) col++
    p.col = col
    group.push(p)
    groupEnd = Math.max(groupEnd, p.end)
  }
  close()
  return timed
}

export function DayCalendar({ trip, day, items, onOpen, onTick }: { trip: Trip; day: Day; items: Item[]; onOpen: (i: Item) => void; onTick: (i: Item) => void }) {
  const placed = place(items)
  const loose = items.filter((i) => minutes(i.start) === null)
  const from = placed.length ? Math.floor(Math.min(...placed.map((p) => p.start)) / 60) : 8
  const to = placed.length ? Math.max(from + 4, Math.ceil(Math.max(...placed.map((p) => p.end)) / 60)) : from + 4
  const y = (m: number) => ((m - from * 60) / 60) * PX_PER_HOUR
  const height = (to - from) * PX_PER_HOUR
  return (
    <div className="grid gap-2">
      {loose.length > 0 && (
        <ul aria-label="No set time" className="flex flex-wrap gap-1.5">
          {loose.map((i) => (
            <li key={i.id} style={{ viewTransitionName: `plan-${i.id}` }}>
              <button onClick={() => onOpen(i)} className="press flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-dashed border-line bg-card px-3 text-[13px] font-semibold">
                <span style={{ color: MIX_COLOR[mixOf(i) ?? 'Relax'] }}><Icon name={KIND_ICON[i.kind] ?? 'flag'} size={15} /></span>
                <span className={i.done ? 'text-muted line-through' : ''}>{i.plan}</span>
                <span className="text-[11px] text-muted">{i.slot || 'no time'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="shadow-card relative rounded-card bg-card" style={{ height: height + 12 }}>
        {Array.from({ length: to - from + 1 }, (_, k) => from + k).map((h) => (
          <div key={h} aria-hidden="true" className="absolute inset-x-0 flex items-start gap-1 px-2" style={{ top: y(h * 60) + 6 }}>
            <span className="w-10 -translate-y-1/2 text-right text-[10.5px] font-semibold text-muted tabular-nums">{clock(`${String(h % 24).padStart(2, '0')}:00`).replace(':00', '').replace(' ', '')}</span>
            <span className="mt-px flex-1 border-t border-dashed border-line" />
          </div>
        ))}
        {placed.map(({ item, start, end, col, cols }) => {
          const mix = mixOf(item)
          const colour = mix ? MIX_COLOR[mix] : 'var(--muted)'
          const top = y(start) + 6
          const tall = Math.max(MIN_PX, y(end) - y(start) - 3)
          const state = planState(trip, item)
          return (
            <div
              key={item.id}
              style={{ top, height: tall, left: `calc(3.4rem + (100% - 3.9rem) * ${col / cols})`, width: `calc((100% - 3.9rem) / ${cols} - 3px)`, viewTransitionName: `plan-${item.id}`, background: `color-mix(in oklab, ${colour} 22%, var(--card))`, borderLeftColor: colour }}
              className={`absolute flex overflow-hidden rounded-lg border-l-4 ${item.done ? 'opacity-60' : ''}`}
            >
              <button onClick={() => onOpen(item)} className="press flex min-w-0 flex-1 flex-col justify-start px-2 py-1 text-left">
                <span className={`block text-[13.5px] leading-tight font-bold ${item.done ? 'line-through' : ''}`}>{item.plan}</span>
                <span className="block truncate text-[11.5px] font-semibold text-muted">{clock(item.start)}{item.end ? `, to ${clock(item.end)}` : ''}{item.where && tall > 70 ? ` · ${item.where}` : ''}</span>
              </button>
              <button data-edit onClick={() => onTick(item)} aria-pressed={item.done} aria-label={`${item.done ? 'Mark not done' : 'Mark done'}: ${item.plan}`} className="press flex w-11 shrink-0 items-start justify-center pt-1.5">
                <span className="scale-[0.8]"><StateCircle state={state} icon={KIND_ICON[item.kind] ?? 'flag'} /></span>
              </button>
            </div>
          )
        })}
      </div>
      <ul className="shadow-card rounded-card bg-card"><NightRow trip={trip} day={day} onOpen={() => { location.hash = 'Lists/Stays' }} /></ul>
    </div>
  )
}
