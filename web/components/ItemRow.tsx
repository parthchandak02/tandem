// One plan in a day, drawn as a stop on a timeline: the time on the left, an icon for what kind of
// plan it is, and the title. The icon's ring says the status, the same way the map's pins do:
// an orange ring is still to book, a filled circle is sorted, a dashed one is optional.
import type { ReactNode } from 'react'
import { clock, zoneName } from '../../shared/time'
import type { Day, Item, Trip } from '../../shared/trip'
import { nights } from '../../shared/budget'
import { daysUntil } from '../../shared/time'
import { Icon } from './Icon'

const KIND_ICON: Record<string, string> = {
  Flight: 'plane', Drive: 'car', Meal: 'meal', Hike: 'hike', Stay: 'stays', Activity: 'flag', 'Free time': 'cup', Alternative: 'swap',
}

export type Look = 'todo' | 'sorted' | 'optional' | 'alt'
export const itemLook = (item: Item): Look =>
  item.kind === 'Alternative' ? 'alt' : item.status === 'To book' || item.status === 'Verify' ? 'todo' : item.status === 'Optional' ? 'optional' : 'sorted'

const STATUS_WORDS: Record<Look, string> = { todo: 'to book', sorted: 'sorted', optional: 'optional', alt: 'an alternative' }

/** The circle on the line: tap it to mark the plan done. */
export function Node({ item, onTick }: { item: Item; onTick: () => void }) {
  const look = itemLook(item)
  const ring = item.done
    ? 'bg-teal text-on-teal border-teal'
    : look === 'todo' ? 'border-hot text-hot bg-card'
    : look === 'sorted' ? 'border-teal bg-teal text-on-teal'
    : 'border-dashed border-muted text-muted bg-card'
  return (
    <button
      onClick={onTick}
      aria-pressed={item.done}
      aria-label={`${item.done ? 'Mark not done' : 'Mark done'}: ${item.plan}, ${STATUS_WORDS[look]}`}
      className={`press relative z-[1] flex size-9 items-center justify-center rounded-full border-2 ${ring}`}
    >
      <Icon name={item.done ? 'check' : (KIND_ICON[item.kind] ?? 'flag')} size={17} />
    </button>
  )
}

/** Kept for lists that aren't timelines, like bookings and the checklist. */
export function Tick({ done, label, onTick }: { done: boolean; label: string; onTick: () => void }) {
  return (
    <button onClick={onTick} aria-label={done ? `Mark not done: ${label}` : `Mark done: ${label}`} aria-pressed={done} className="press relative flex w-12 shrink-0 items-center justify-center">
      <span className="flex size-[26px] items-center justify-center rounded-full border-[2.5px] border-teal text-teal">{!done && <span className="opacity-30"><Icon name="check" size={14} /></span>}</span>
      {done && (
        <span className="stamp absolute top-1/2 left-0.5 -mt-2.5 rounded-md border-[2.5px] border-hot bg-card px-1 text-[11px] leading-4 font-extrabold text-hot">
          DONE
        </span>
      )}
    </button>
  )
}

function When({ item, zone }: { item: Item; zone?: string }) {
  if (!item.start) return <span className="text-[12px] font-semibold text-muted">{item.slot}</span>
  const [time, half] = clock(item.start).split(' ')
  const elsewhere = item.timeZone && zone && item.timeZone !== zone
  return (
    <>
      <span className="text-[15px] leading-tight font-bold tabular-nums">{time}<span className="ml-0.5 text-[11px] font-semibold text-muted">{half}</span></span>
      {item.end && <span className="text-[12px] leading-tight font-medium text-muted tabular-nums">{clock(item.end)}</span>}
      {elsewhere && <span className="text-[11px] leading-tight font-semibold text-muted">{zoneName(item.timeZone).replace(/ time$/, '')}</span>}
    </>
  )
}

export function ItemRow({ item, zone, onOpen, onTick, handle }: { item: Item; zone?: string; onOpen: () => void; onTick: () => void; showStatus?: boolean; handle?: ReactNode }) {
  const quiet = item.done || item.kind === 'Alternative'
  return (
    <li className="drag-row timeline-row relative flex items-stretch">
      <button onClick={onOpen} tabIndex={-1} aria-hidden="true" className="flex w-[4.75rem] shrink-0 flex-col items-end justify-center py-3 pr-1 pl-2 text-right">
        <When item={item} zone={zone} />
      </button>
      <div className="timeline-node relative flex w-12 shrink-0 items-center justify-center">
        <Node item={item} onTick={onTick} />
      </div>
      <button onClick={onOpen} className="press min-h-[60px] min-w-0 flex-1 py-3 pr-2 text-left">
        <span className={`block text-[16px] leading-snug font-semibold ${quiet ? 'text-muted' : ''} ${item.done ? 'line-through decoration-1' : ''}`}>{item.plan}</span>
        {item.where && <span className="block truncate text-[13px] font-medium text-muted">{item.where}</span>}
      </button>
      {handle}
    </li>
  )
}

/** What the circles mean, once per list. */
export function TimelineKey({ bigDay = false }: { bigDay?: boolean }) {
  const dot = 'inline-block size-3 rounded-full border-2'
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12px] font-semibold text-muted">
      <span className="flex items-center gap-1"><span className={`${dot} border-hot`} />To book</span>
      <span className="flex items-center gap-1"><span className={`${dot} border-teal bg-teal`} />Sorted</span>
      <span className="flex items-center gap-1"><span className={`${dot} border-dashed border-muted`} />Optional</span>
      {bigDay && <span className="flex items-center gap-1"><span className="inline-block size-2 rounded-full bg-hot" />Big day</span>}
    </p>
  )
}

/** Where you sleep, as the last stop of the day. Its ring shows whether the stay is booked. */
export function NightRow({ trip, day, onOpen }: { trip: Trip; day: Day; onOpen: () => void }) {
  if (day.nightAt === 'Transit') {
    return (
      <li data-fixed="true" className="timeline-row relative flex items-stretch">
        <span className="flex w-[4.75rem] shrink-0 items-center justify-end pr-1 pl-2 text-[12px] font-semibold text-muted">Night</span>
        <div className="timeline-node relative flex w-12 shrink-0 items-center justify-center">
          <span className="relative z-[1] flex size-9 items-center justify-center rounded-full border-2 border-dashed border-muted bg-card text-muted"><Icon name="plane" size={17} /></span>
        </div>
        <p className="flex min-h-[60px] flex-1 items-center py-3 pr-2 text-[16px] font-semibold">On the plane</p>
      </li>
    )
  }
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  if (!stay) return null
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  const booked = !!booking?.booked
  const total = nights(stay)
  const nth = stay.checkIn ? daysUntil(day.date, stay.checkIn) + 1 : 0
  const sub = stay.checkIn === day.date ? `Check in${total > 1 ? `, ${total} nights` : ''}` : nth > 0 && total > 1 ? `Night ${nth} of ${total}` : stay.base
  return (
    <li data-fixed="true" className="timeline-row relative flex items-stretch">
      <button onClick={onOpen} tabIndex={-1} aria-hidden="true" className="flex w-[4.75rem] shrink-0 items-center justify-end pr-1 pl-2 text-[12px] font-semibold text-muted">Night</button>
      <div className="timeline-node relative flex w-12 shrink-0 items-center justify-center">
        <span className={`relative z-[1] flex size-9 items-center justify-center rounded-full border-2 ${booked ? 'border-teal bg-teal text-on-teal' : 'border-hot bg-card text-hot'}`}><Icon name="moon" size={17} /></span>
      </div>
      <button onClick={onOpen} aria-label={`Night at ${stay.place}, ${booked ? 'booked' : 'to book'}`} className="press min-h-[60px] min-w-0 flex-1 py-3 pr-2 text-left">
        <span className="block text-[16px] leading-snug font-semibold">{stay.place}</span>
        <span className="block truncate text-[13px] font-medium text-muted">{sub}</span>
      </button>
    </li>
  )
}
