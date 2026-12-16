// One plan in a day, drawn as a stop on a timeline: the time on the left, an icon for what kind of
// plan it is, and the title. The circle says what the plan is; a small badge in its corner says
// where it stands: a green tick is booked, an orange ring with ! is still to book, no badge needs
// nothing, a dashed circle is optional, and a blue circle with a tick is done. The map uses the same.
import { LABEL_GAP, MIN_ROW, span, type RowScale } from '../../shared/scale'
import { mixOf } from '../../shared/balance'
import { MIX_COLOR, mixInk, mixWash } from './Balance'
import { Stars } from './Rating'
import { VIEW } from '../lib/view'
import { useState, type ReactNode } from 'react'
import { clock, zoneName } from '../../shared/time'
import type { Day, Item, Trip } from '../../shared/trip'
import { planState, type PlanState } from '../../shared/status'
import { Icon } from './Icon'

export const PLAN_ICON: Record<string, string> = {
  Flight: 'plane', Drive: 'car', Meal: 'meal', Hike: 'hike', Stay: 'stays', Activity: 'flag', 'Free time': 'cup', Alternative: 'swap',
}

const STATUS_WORDS: Record<PlanState, string> = { done: 'done', booked: 'booked', todo: 'to book', optional: 'optional', free: 'nothing to book', alt: 'an alternative' }

/** The corner mark: a tick on green for booked, ! on orange for to book. */
function Badge({ state }: { state: 'booked' | 'todo' }) {
  return (
    <span aria-hidden="true" className={`absolute -right-1.5 -bottom-1 flex size-[18px] items-center justify-center rounded-full border-2 border-card ${state === 'booked' ? 'bg-ok text-on-ok' : 'bg-hot text-white'}`}>
      {state === 'booked' ? <Icon name="check" size={10} /> : <span className="text-[11px] leading-none font-extrabold">!</span>}
    </span>
  )
}

/** The circle on its own, for the timeline, the night row and the key. */
export function StateCircle({ state, icon, size = 'size-9', tint }: { state: PlanState; icon: string; size?: string; /** The plan's mix colour for the icon (Parth, 25 Nov 2026). */ tint?: { ink: string; wash: string } }) {
  const ring = state === 'done' ? 'bg-done text-on-done border-done'
    : state === 'todo' ? 'border-hot bg-card text-ink'
    : state === 'optional' || state === 'alt' ? 'border-dashed border-muted bg-card text-muted'
    : 'border-line bg-card text-ink'
  return (
    <span className={`relative z-[1] flex ${size} items-center justify-center rounded-full border-2 ${ring}`} style={tint && (state === 'booked' || state === 'todo' || state === 'free') ? { color: tint.ink, background: tint.wash } : undefined}>
      <Icon name={state === 'done' ? 'check' : icon} size={17} />
      {(state === 'booked' || state === 'todo') && <Badge state={state} />}
    </span>
  )
}

/** The circle on the line: tap it to mark the plan done. */
export function Node({ trip, item, onTick }: { trip: Trip; item: Item; onTick: () => void }) {
  const state = planState(trip, item)
  const mix = mixOf(item)
  const tint = mix ? { ink: mixInk(mix), wash: mixWash(mix) } : undefined
  // The view-only copy shows where a plan stands but can't tick it.
  if (VIEW) return <span className="relative z-[1] -m-1 rounded-full p-1"><StateCircle state={state} icon={PLAN_ICON[item.kind] ?? 'flag'} tint={tint} /></span>
  return (
    <button onClick={onTick} aria-pressed={item.done} aria-label={`${item.done ? 'Mark not done' : 'Mark done'}: ${item.plan}, ${STATUS_WORDS[state]}`} className="press relative z-[1] -m-1 rounded-full p-1">
      <StateCircle state={state} icon={PLAN_ICON[item.kind] ?? 'flag'} tint={tint} />
    </button>
  )
}

/** Kept for lists that aren't timelines, like bookings and the checklist. */
export function Tick({ done, label, onTick }: { done: boolean; label: string; onTick: () => void }) {
  if (VIEW) return <span className="relative flex w-12 shrink-0 items-center justify-center"><span className={`flex size-[26px] items-center justify-center rounded-full border-[2.5px] ${done ? 'border-done bg-done text-on-done' : 'border-line'}`}>{done && <Icon name="check" size={14} />}</span></span>
  return (
    <button onClick={onTick} aria-label={done ? `Mark not done: ${label}` : `Mark done: ${label}`} aria-pressed={done} className="press relative flex w-12 shrink-0 items-center justify-center">
      <span className="flex size-[26px] items-center justify-center rounded-full border-[2.5px] border-quiet text-quiet">{!done && <span className="opacity-30"><Icon name="check" size={14} /></span>}</span>
      {done && (
        <span className="stamp absolute top-1/2 left-0.5 -mt-2.5 rounded-md border-[2.5px] border-hot bg-card px-1 text-[11px] leading-4 font-extrabold text-hot">
          DONE
        </span>
      )}
    </button>
  )
}

/** Packing list only: packed / not packed, no DONE stamp (that mark is for checklist and bookings). */
export function PackTick({ packed, label, onTick }: { packed: boolean; label: string; onTick: () => void }) {
  if (VIEW) {
    return (
      <span className="relative flex w-12 shrink-0 items-center justify-center">
        <span className={`flex size-[26px] items-center justify-center rounded-full border-[2.5px] ${packed ? 'border-teal bg-teal text-on-teal' : 'border-line'}`}>{packed && <Icon name="check" size={14} />}</span>
      </span>
    )
  }
  return (
    <button onClick={onTick} aria-label={packed ? `Mark not packed: ${label}` : `Mark packed: ${label}`} aria-pressed={packed} className="press relative flex w-12 shrink-0 items-center justify-center">
      <span className={`flex size-[26px] items-center justify-center rounded-full border-[2.5px] ${packed ? 'border-teal bg-teal text-on-teal' : 'border-quiet text-quiet'}`}>
        {packed ? <Icon name="check" size={14} /> : <span className="opacity-30"><Icon name="check" size={14} /></span>}
      </span>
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

export function ItemRow({ trip, item, zone, onOpen, onTick, handle, fixed, scale }: { trip: Trip; item: Item; zone?: string; onOpen: () => void; onTick: () => void; showStatus?: boolean; handle?: ReactNode; fixed?: boolean; scale?: RowScale }) {
  const quiet = item.done || item.kind === 'Alternative'
  const mix = mixOf(item)
  const body = (
    <>
      <button onClick={onOpen} tabIndex={-1} aria-hidden="true" className={`flex w-[4.375rem] shrink-0 flex-col items-end py-2 pr-1 pl-1 text-right ${scale ? 'justify-start pt-3' : 'justify-center'}`}>
        <When item={item} zone={zone} />
      </button>
      <div className={`timeline-node relative flex w-12 shrink-0 justify-center ${scale ? 'items-start pt-2' : 'items-center'}`}>
        {/* While a plan lasts, a band in its colour runs down the line. */}
        {scale && scale.height > MIN_ROW && <span aria-hidden="true" className="absolute top-8 bottom-2 left-1/2 w-2 -translate-x-1/2 rounded-full opacity-55" style={{ background: mix ? MIX_COLOR[mix] : 'var(--line)' }} />}
        <Node trip={trip} item={item} onTick={onTick} />
      </div>
      <button onClick={onOpen} className={`press min-h-[52px] min-w-0 flex-1 py-2 pr-2 text-left ${scale ? 'self-start pt-2.5' : ''}`}>
        <span className={`block text-[16px] leading-snug font-semibold ${quiet ? 'text-muted' : ''}`}>{item.plan}</span>
        {item.rating ? <span className="flex items-center gap-1.5"><Stars value={item.rating} />{item.review && <span className="truncate text-[13px] text-muted">{item.review}</span>}</span> : item.where && <span className="block truncate text-[13px] font-medium text-muted">{item.where}</span>}
      </button>
      {handle}
    </>
  )
  if (!scale) {
    return <li data-fixed={fixed ? 'true' : undefined} className="drag-row timeline-row relative flex items-stretch">{body}</li>
  }
  return (
    <li data-fixed={fixed ? 'true' : undefined} className="drag-row timeline-row scaled relative">
      {scale.gapPx > 0 && (
        <div className={`timeline-gap relative flex items-center ${scale.folded ? 'folded' : ''}`} style={{ height: scale.gapPx }}>
          {scale.freeBefore >= LABEL_GAP && <span className="ml-[calc(4.375rem+3rem)] rounded-full border-[1.5px] border-dashed border-line bg-paper px-2.5 text-[12px] leading-[18px] font-bold text-muted">{span(scale.freeBefore)} free</span>}
        </div>
      )}
      <div className="flex items-stretch" style={{ minHeight: scale.height }}>{body}</div>
    </li>
  )
}

/** Done plans fold into one blue row at the top of the day, so the day shows what is left. Tap to see them. */
export function DoneFold({ trip, items, zone, onOpen, onTick }: { trip: Trip; items: Item[]; zone?: string; onOpen: (item: Item) => void; onTick: (item: Item) => void }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <>
      <li data-fixed="true" className="timeline-row relative flex items-stretch">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="press flex min-h-11 w-full items-center text-left">
          <span className="w-[4.375rem] shrink-0" />
          <span className="flex w-12 shrink-0 justify-center"><span className="relative z-[1] flex size-7 items-center justify-center rounded-full bg-done text-on-done"><Icon name="check" size={14} /></span></span>
          <span className="min-w-0 flex-1 truncate pr-2 text-[14px] font-semibold text-done">{items.length} done · {items.map((i) => i.plan).join(', ')}</span>
          <span className={`mr-3 text-muted transition-transform ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={16} /></span>
        </button>
      </li>
      {open && items.map((i) => <ItemRow fixed trip={trip} zone={zone} key={i.id} item={i} onOpen={() => onOpen(i)} onTick={() => onTick(i)} />)}
    </>
  )
}

/** What the circles mean, once per list. */
export function TimelineKey() {
  const dot = 'relative inline-block size-3.5 rounded-full border-2'
  const corner = (bg: string) => <span className={`absolute -right-1 -bottom-1 size-2 rounded-full ${bg}`} />
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[13px] font-semibold text-muted">
      <span className="flex items-center gap-1.5"><span className={`${dot} border-line`}>{corner('bg-ok')}</span>Booked</span>
      <span className="flex items-center gap-1.5"><span className={`${dot} border-hot`}>{corner('bg-hot')}</span>To book</span>
      <span className="flex items-center gap-1.5"><span className={`${dot} border-dashed border-muted`} />Optional</span>
      <span className="flex items-center gap-1.5"><span className={`${dot} border-done bg-done`} />Done</span>
    </p>
  )
}

function NightTap({ view, onClick, label, children }: { view: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  const cls = 'min-h-[52px] min-w-0 flex-1 py-2 pr-2 text-left'
  return view ? <span className={`${cls} block`}>{children}</span> : <button onClick={onClick} aria-label={label} className={`press ${cls}`}>{children}</button>
}

/** Where you sleep, as the last stop of the day. Its ring shows whether the stay is booked. */
/** Where a night's row leads: Stays, at that night's own options (Parth, 26 Nov 2026), not the top. */
export const nightHash = (day: Day) => (day.nightAt && day.nightAt !== 'Transit' ? `Lists/Stays/${day.nightAt}` : 'Lists/Stays')

export function NightRow({ trip, day, onOpen, stubs = false }: { trip: Trip; day: Day; onOpen: () => void; stubs?: boolean }) {
  if (day.nightAt === 'Transit') {
    return (
      <li data-fixed="true" className="timeline-row relative flex items-stretch">
        <span className="flex w-[4.375rem] shrink-0 items-center justify-end pr-1 pl-1 text-[12px] font-semibold text-muted">Night</span>
        <div className="timeline-node relative flex w-12 shrink-0 items-center justify-center">
          <StateCircle state="optional" icon="plane" />
        </div>
        <p className="flex min-h-[52px] flex-1 items-center py-2 pr-2 text-[16px] font-semibold">On the plane</p>
      </li>
    )
  }
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  if (!stay) return null
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  const booked = !!booking?.booked
  // The nights in a row at this stay, from the days themselves, so a change of plan shows at once.
  const order = trip.days.map((d) => d.day)
  const at = order.indexOf(day.day)
  let first = at
  let last = at
  while (first > 0 && trip.days[first - 1].nightAt === day.nightAt) first--
  while (last < trip.days.length - 1 && trip.days[last + 1].nightAt === day.nightAt) last++
  const total = last - first + 1
  const nth = at - first + 1
  const sub = total > 1 ? `Night ${nth} of ${total}` : stay.base
  // A stay over several nights is joined across the days. With columns side by side, NightThreads
  // draws the line between rows; with one day on screen, a stub off the row's edge (plain CSS, so it
  // scrolls with the row) shows the stay carries on. It is as long as the page's side padding, so the page never scrolls sideways.
  const stub = 'night-stub pointer-events-none absolute top-1/2 h-[2px] w-3 -translate-y-1/2 rounded-full bg-sun'
  return (
    <li data-fixed="true" data-night={total > 1 ? stay.id : undefined} data-night-at={total > 1 ? at : undefined} className={`timeline-row relative flex items-stretch ${total > 1 ? 'bg-quiet/[0.08]' : ''}`}>
      {stubs && nth > 1 && <span aria-hidden="true" className={`${stub} right-full`} />}
      {stubs && nth < total && <span aria-hidden="true" className={`${stub} left-full`} />}
      {VIEW ? <span className="flex w-[4.375rem] shrink-0 items-center justify-end pr-1 pl-1 text-[12px] font-semibold text-muted">Night</span> : <button onClick={onOpen} tabIndex={-1} aria-hidden="true" className="flex w-[4.375rem] shrink-0 items-center justify-end pr-1 pl-1 text-[12px] font-semibold text-muted">Night</button>}
      <div className="timeline-node relative flex w-12 shrink-0 items-center justify-center">
        <StateCircle state={booked ? 'booked' : 'todo'} icon="moon" />
      </div>
      {/* The view-only copy only shows where the night is; managing stays is for the travellers. */}
      <NightTap view={VIEW} onClick={onOpen} label={`Night ${nth} of ${total} at ${stay.place}, ${booked ? 'booked' : 'to book'}`}>
        <span className="block text-[16px] leading-snug font-semibold">{stay.place}</span>
        <span className="flex items-center gap-2 text-[13px] font-medium text-muted">
          <span className="truncate">{sub}</span>
          {total > 1 && <span aria-hidden="true" className="flex gap-1">{Array.from({ length: total }, (_, k) => <span key={k} className={`size-1.5 rounded-full ${k < nth ? 'bg-quiet' : 'bg-line'}`} />)}</span>}
        </span>
      </NightTap>
    </li>
  )
}
