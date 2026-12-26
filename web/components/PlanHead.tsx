// The top of the Plan, the same over the list and the map: the trip, List or Map, and every day.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { dateParts, dayLabel, daysUntil, localDate, todayView } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { Icon } from './Icon'
import { segBox, segItem } from './ui'

export function PlanHead({ trip, now, view, index, cols = 1, visible, onDay, help }: {
  trip: Trip
  now: number
  view: 'Plan' | 'Map'
  /** The day you're on, by its place in the trip, and how many show side by side. */
  index: number
  cols?: number
  visible: boolean
  onDay: (index: number) => void
  /** What the circles and colours mean, behind the i. */
  help?: ReactNode
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [keyOpen, setKeyOpen] = useState(false)
  const first = trip.days[0], last = trip.days[trip.days.length - 1]
  const until = first ? daysUntil(first.date, localDate(now, trip.timeZone)) : 0
  const today = todayView(trip, now).day
  const short = (iso: string) => { const p = dateParts(iso); return `${p.date} ${p.month}` }
  const span = first && last ? `${short(first.date)} to ${short(last.date)}` : ''
  const when = until > 0 ? `${until} ${until === 1 ? 'day' : 'days'} to go` : today && last ? `Day ${today.day} of ${last.day}` : ''
  // The labels only change with the days.
  const tiles = useMemo(() => trip.days.map((d) => ({ d, parts: dateParts(d.date), label: `Day ${d.day}, ${dayLabel(d.date)}${d.title ? `: ${d.title}` : ''}` })), [trip.days])
  useEffect(() => {
    const el = strip.current
    const on = el?.querySelector<HTMLElement>('[aria-current="true"]')
    if (el && on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' })
  }, [index, visible])
  return (
    <header className="shrink-0 px-(--gutter) pb-2">
      <div className="@min-[760px]:flex @min-[760px]:items-center @min-[760px]:gap-4 @min-[760px]:pr-[calc(var(--bar-w,9rem)+8px)]">
        <h1 className="trip-title h-11 truncate text-[clamp(20px,5.8cqw,26px)] leading-[44px] @max-[759px]:pr-[calc(var(--bar-w,9rem)+8px)]">{trip.name}</h1>
        <div className="flex flex-1 items-center justify-between gap-3">
          <p className="min-w-0 truncate text-[13px] font-semibold text-muted"><span className={when ? 'hidden @min-[760px]:inline' : ''}>{span}{span && when && ' · '}</span>{when && <span className="text-ink">{when}</span>}</p>
          <nav aria-label="View" className={`${segBox} w-40 shrink-0 grid-cols-2`}>
            {([['Plan', 'List', 'todo'], ['Map', 'Map', 'map']] as const).map(([hash, name, icon]) => (
              <a key={hash} href={`#${hash}`} aria-current={view === hash ? 'page' : undefined} className={segItem(view === hash)}><Icon name={icon} size={16} />{name}</a>
            ))}
          </nav>
        </div>
      </div>
      <div className="mt-1.5 flex items-center">
        <div ref={strip} data-day-strip className="pager relative -ml-(--gutter) flex min-w-0 gap-1 overflow-x-auto pl-(--gutter)">
          {tiles.map(({ d, parts, label }, i) => {
            const inView = i >= index && i < index + cols
            return (
              <button
                key={d.id}
                onClick={() => onDay(i)}
                aria-current={i === index ? 'true' : undefined}
                aria-label={label}
                className={`press grid h-11 min-w-11 shrink-0 content-center justify-items-center rounded-card px-1 text-[11px] leading-tight font-bold ${inView ? 'bg-sun/25 text-ink' : 'text-muted'}`}
                style={{ boxShadow: i === index ? 'inset 0 0 0 var(--ring-w) var(--teal)' : undefined }}
              >
                <span>{d.id === today?.id ? 'Today' : parts.weekday.slice(0, 2)}</span>
                <span className="font-display text-[15px] leading-none font-semibold text-ink">{parts.date}</span>
              </button>
            )
          })}
        </div>
        {help && <button onClick={() => setKeyOpen(!keyOpen)} aria-expanded={keyOpen} aria-label="What the circles and colours mean" className="press -mr-3 flex size-11 shrink-0 items-center justify-center text-muted"><Icon name="info" size={16} /></button>}
      </div>
      {help && keyOpen && <div role="note" className="enter mt-1 flex flex-col gap-1.5 rounded-card bg-card px-2 py-2 text-[13px]">{help}</div>}
    </header>
  )
}
