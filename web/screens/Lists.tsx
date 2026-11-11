// Everything still to sort out, one list at a time: stays, bookings, checklist, ideas and flights.
import { useState } from 'react'
import { stayCost } from '../../shared/budget'
import { stayChoices, type StayChoice } from '../../shared/decide'
import { dayLabel, daysUntil, localDate } from '../../shared/time'
import { type Booking, type ChecklistItem, type DeletedRow, type Stay, type Trip, type Wish } from '../../shared/trip'
import { validate, type Problem } from '../../shared/validate'
import { flightTime } from '../../shared/wallet'
import { Icon } from '../components/Icon'
import { Tick } from '../components/ItemRow'
import { Amount } from '../components/Amount'
import { FlightLinks } from '../components/FlightLinks'
import { usePeople } from '../lib/people'
import { codesFor } from '../../shared/people'
import { bookingFlights, flightSearch } from '../../shared/links'
import { bookingQueue, deadlineTag, groupedBookings } from '../../shared/booking'
import { money } from '../../shared/money'
import { BookingTag } from '../components/BookingTag'
import { Progress } from '../components/Progress'
import { Choice, dayOptions } from '../components/Choice'
import { docsFor } from '../../shared/documents'
import type { TripDocument } from '../../shared/trip'
import { DocLinks, DocList } from '../components/Documents'

export const SEGMENTS = ['Stays', 'Bookings', 'Docs', 'Checklist', 'Ideas', 'Flights', 'Checks', 'Deleted'] as const
export type Segment = (typeof SEGMENTS)[number]

export interface ListActions {
  onLike: (stay: Stay) => void
  onChoose: (stay: Stay) => void
  onShow: (placeId: string) => void
  onBooked: (b: Booking) => void
  onConfirm: (b: Booking, code: string) => void
  onChecklist: (c: ChecklistItem) => void
  onAddChecklist: (task: string, category: string) => void
  onIdeaToDay: (wish: Wish, day: number) => void
  onDeleteCheck: (c: ChecklistItem) => void
  onRestore: (row: DeletedRow) => void
  onProblem: (problem: Problem) => void
  onBookFlow: (bookingId?: string) => void
  onDoc: (d: TripDocument) => void
  onAddDoc: (linkTo?: string) => void
}

const card = 'shadow-card rounded-card bg-card'
const small = 'press flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-line px-3 text-sm font-bold'
const heading = 'font-hand mb-1 px-1 text-teal'
const row = 'border-b-2 border-dashed border-line last:border-b-0'

function Option({ trip, stay, who, canChoose, actions, isPlan = false }: { trip: Trip; stay: Stay; who: string; canChoose: boolean; actions: ListActions; isPlan?: boolean }) {
  const total = stayCost(stay)
  const liked = stay.votes.includes(who)
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  return (
    <article aria-label={stay.place} className={`${card} flex flex-col p-4`}>
      {isPlan && (booking?.booked ? (
        <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold"><span className="inline-flex h-6 items-center gap-1 rounded-full bg-teal px-2.5 text-[12px] text-on-teal"><Icon name="check" size={13} />Booked</span>{booking.confirmation && <span className="font-mono">{booking.confirmation}</span>}{booking.bookedBy && <span className="font-semibold text-muted">by {booking.bookedBy}</span>}</p>
      ) : (
        <p className="mb-2"><span className="inline-flex h-6 items-center rounded-full border-2 border-hot px-2.5 text-[12px] font-bold text-hot">Not booked yet</span></p>
      ))}
      <h3 className="text-lg leading-snug font-extrabold">{stay.place}</h3>
      <p className="mt-0.5 text-sm font-semibold text-muted">{[stay.type, stay.rating].filter(Boolean).join(', ')}</p>
      <p className="mt-2 text-[15px] font-bold">
        <Amount trip={trip} amount={total} currency={stay.currency} /> <span className="font-medium text-muted">total</span>
      </p>
      {stay.why && <p className="mt-2 text-[15px] leading-snug">{stay.why}</p>}
      {stay.tip && <p className="mt-1 text-sm leading-snug text-muted">{stay.tip}</p>}
      {stay.votes.length > 0 && <p className="mt-2 text-sm font-semibold text-teal">Liked by {stay.votes.join(' and ')}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        {isPlan && booking && !booking.booked && <button onClick={() => actions.onBookFlow(booking.id)} className="press min-h-11 w-full rounded-xl bg-hot px-4 text-sm font-bold text-white">Book this stay</button>}
        {isPlan && booking?.booked && <button onClick={() => actions.onBooked(booking)} className={small}><Icon name="undo" size={16} />Undo booking</button>}
        {canChoose && <button onClick={() => actions.onChoose(stay)} className="press min-h-11 rounded-xl bg-hot px-4 text-sm font-bold text-white">Use this stay</button>}
        <button onClick={() => actions.onLike(stay)} aria-pressed={liked} className={`${small} ${liked ? 'border-teal bg-teal text-on-teal' : ''}`}>{liked && <Icon name="check" size={16} />}Like</button>
        {stay.placeId && <button onClick={() => actions.onShow(stay.placeId)} aria-label={`Show ${stay.place} on the map`} className={`${small} w-11 px-0`}><Icon name="pin" size={18} /></button>}
        {stay.link && <a href={stay.link} target="_blank" rel="noreferrer" aria-label={`Open ${stay.place}`} className={`${small} w-11 px-0`}><Icon name="link" size={18} /></a>}
      </div>
    </article>
  )
}

function Stop({ trip, choice, who, actions }: { trip: Trip; choice: StayChoice; who: string; actions: ListActions }) {
  const [open, setOpen] = useState(false)
  const others = choice.options.filter((s) => s.id !== choice.plan?.id)
  const liked = others.find((s) => s.votes.length > 0)
  return (
    <section aria-label={choice.base}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h2 className="text-2xl font-extrabold tracking-tight">{choice.base}</h2>
        <p className="text-sm font-semibold text-muted">{dayLabel(choice.checkIn)}, {choice.nights} night{choice.nights === 1 ? '' : 's'}{choice.booked ? ', booked' : ''}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {choice.plan && <Option trip={trip} stay={choice.plan} who={who} canChoose={false} actions={actions} isPlan />}
        {open && others.map((s) => <Option key={s.id} trip={trip} stay={s} who={who} canChoose={!choice.booked} actions={actions} />)}
      </div>
      {others.length > 0 && !choice.booked && (
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="press mt-1 min-h-11 px-1 text-sm font-bold text-teal">
          {open ? 'Hide other options' : `${others.length} other option${others.length === 1 ? '' : 's'}${liked ? `, ${liked.votes.join(' and ')} liked one` : ''}`}
        </button>
      )}
    </section>
  )
}

function Stays({ trip, who, actions }: { trip: Trip; who: string; actions: ListActions }) {
  const stops = stayChoices(trip)
  const booked = stops.filter((c) => c.booked).length
  return (
    <div className="grid gap-7">
      <Progress done={booked} total={stops.length} label={`${booked} of ${stops.length} stays booked`} />
      {stops.map((c) => <Stop key={c.base} trip={trip} choice={c} who={who} actions={actions} />)}
    </div>
  )
}

function BookingRow({ trip, booking, today, now, onJustBooked, actions }: { trip: Trip; booking: Booking; today: string; now: number; onJustBooked: () => void; actions: ListActions }) {
  const [open, setOpen] = useState(false)
  const search = flightSearch(trip, bookingFlights(trip, booking.id))
  const [people] = usePeople()
  const codes = codesFor(people, booking.what)
  const docs = docsFor(trip, booking.id)
  const tag = deadlineTag(booking, today, now)
  const tick = () => {
    if (!booking.booked) {
      setOpen(true)
      onJustBooked()
    }
    actions.onBooked(booking)
  }
  return (
    <li className={row}>
      <div className="flex items-stretch">
        <Tick done={booking.booked} label={booking.what} onTick={tick} />
        <button onClick={() => (booking.booked ? setOpen(!open) : actions.onBookFlow(booking.id))} aria-expanded={booking.booked ? open : undefined} className="press min-h-16 min-w-0 flex-1 py-3 pr-4 text-left">
          <span className="block text-base leading-snug font-semibold">{booking.what}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-muted">
            <BookingTag tag={tag} />
            {booking.booked && booking.confirmation && <span className="font-mono text-ink">{booking.confirmation}</span>}
            {booking.booked && booking.bookedBy && <span>by {booking.bookedBy}</span>}
            {booking.costTotal ? <span>{money(trip, booking.costTotal, booking.currency).main}</span> : null}
          </span>
        </button>
      </div>
      {open && (
        <div className="grid gap-2 px-4 pb-4 pl-12">
          {booking.terms && <p className="text-sm leading-snug text-muted">{booking.terms}</p>}
          {booking.cancelBy && <p className="text-sm font-semibold">Free to cancel until {dayLabel(booking.cancelBy)}</p>}
          {!booking.booked && <button onClick={() => actions.onBookFlow(booking.id)} className={`${small} border-hot bg-hot text-white`}>Book this now</button>}
          {booking.booked && <button onClick={() => actions.onBooked(booking)} className={`${small} justify-self-start`}><Icon name="undo" size={16} />Undo booking</button>}
          <label className="text-sm text-muted">
            Confirmation number
            <input key={booking.confirmation} defaultValue={booking.confirmation} autoComplete="off" onBlur={(e) => e.target.value !== booking.confirmation && actions.onConfirm(booking, e.target.value.trim())} className="mt-1 min-h-11 w-full rounded-xl border-2 border-line bg-paper px-3 font-medium text-ink" />
          </label>
          {booking.link && <a href={booking.link} target="_blank" rel="noreferrer" className={small}><Icon name="link" size={16} />Open booking site</a>}
          {search && <FlightLinks search={search} />}
          <DocLinks docs={docs} onOpen={actions.onDoc} />
          <button onClick={() => actions.onAddDoc(booking.id)} className="press min-h-10 justify-self-start text-sm font-bold text-teal">Add a document</button>
          {codes.map(({ person, code }) => (
            <p key={code.id} className="rounded-xl bg-paper px-3 py-2 text-sm"><span className="font-semibold text-muted">{code.label}{people.length > 1 ? `, ${person}'s` : ''}: </span><span className="font-mono font-bold select-text">{code.code}</span>{code.notes ? <span className="text-muted">. {code.notes}</span> : null}</p>
          ))}
        </div>
      )}
    </li>
  )
}

function Bookings({ trip, now, actions }: { trip: Trip; now: number; actions: ListActions }) {
  const left = bookingQueue(trip).length
  const today = localDate(now, trip.timeZone)
  // A booking stays where it is until you leave this list, so its confirmation can be typed in.
  const [justBooked, setJustBooked] = useState<string[]>([])
  const settled = (b: Booking) => b.booked && !justBooked.includes(b.id)
  const groups = groupedBookings(trip).map((g) => ({ ...g, bookings: [...g.bookings].sort((a, b) => Number(settled(a)) - Number(settled(b)) || (a.bookBy || '9999').localeCompare(b.bookBy || '9999')) }))
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="lg:col-span-2"><Progress done={trip.bookings.length - left} total={trip.bookings.length} label={`${trip.bookings.length - left} of ${trip.bookings.length} booked`} /></div>
      {left > 0 && (
        <button onClick={() => actions.onBookFlow()} className="press shadow-card flex min-h-14 items-center justify-between gap-3 rounded-card bg-hot px-5 text-left font-bold text-white lg:col-span-2">
          <span>Book next, one at a time</span>
          <Icon name="arrow" size={22} />
        </button>
      )}
      {groups.map(({ group, bookings, booked }) => (
        <section key={group} aria-label={group}>
          <h2 className={`${heading} flex items-baseline justify-between`}>{group}<span className="text-[13px] font-semibold text-muted">{booked === bookings.length ? 'All booked' : `${booked} of ${bookings.length} booked`}</span></h2>
          <ul className={card}>{bookings.map((b) => <BookingRow key={b.id} trip={trip} booking={b} today={today} now={now} onJustBooked={() => setJustBooked([...justBooked, b.id])} actions={actions} />)}</ul>
        </section>
      ))}
    </div>
  )
}

function Checklist({ trip, actions }: { trip: Trip; actions: ListActions }) {
  const categories = [...new Set(trip.checklist.map((c) => c.category))]
  const left = trip.checklist.filter((c) => !c.done).length
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <form
        className="flex gap-2 lg:col-span-2"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const data = new FormData(form)
          actions.onAddChecklist(String(data.get('task')).trim(), String(data.get('category')))
          form.reset()
        }}
      >
        <input name="task" required aria-label="New checklist item" placeholder="Add to the list" autoComplete="off" className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-card px-3 font-medium text-ink" />
        <div className="w-36 shrink-0"><Choice label="Category" hideLabel name="category" variant="list" defaultValue={categories[0]} options={categories.map((c) => ({ value: c, label: c }))} /></div>
        <button aria-label="Add to the list" className="press flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hot text-2xl font-bold text-white">+</button>
      </form>
      <div className="lg:col-span-2"><Progress done={trip.checklist.length - left} total={trip.checklist.length} label={left ? `${trip.checklist.length - left} of ${trip.checklist.length} done` : 'All done'} /></div>
      {categories.map((category) => (
        <section key={category} aria-label={category}>
          <h2 className={heading}>{category}</h2>
          <ul className={card}>
            {trip.checklist.filter((c) => c.category === category).map((c) => (
              <li key={c.id} className={`flex items-stretch ${row}`}>
                <Tick done={c.done} label={c.task} onTick={() => actions.onChecklist(c)} />
                <div className="min-h-14 min-w-0 flex-1 py-3 pr-4">
                  <p className={`text-base leading-snug font-semibold ${c.done ? 'text-muted' : ''}`}>{c.task}</p>
                  {(c.due || c.notes) && <p className="mt-0.5 text-[13px] leading-snug font-medium text-muted">{[c.due && `By ${dayLabel(c.due)}`, c.notes].filter(Boolean).join('. ')}</p>}
                </div>
                {c.link && <a href={c.link} target="_blank" rel="noreferrer" aria-label={`Open the link for ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-teal"><Icon name="link" size={18} /></a>}
                <button onClick={() => actions.onDeleteCheck(c)} aria-label={`Delete ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-muted"><Icon name="close" size={16} /></button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Ideas({ trip, actions }: { trip: Trip; actions: ListActions }) {
  const skipped = trip.wishlist.filter((w) => w.inPlan !== 'In plan')
  const planned = trip.wishlist.filter((w) => w.inPlan === 'In plan')
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {skipped.length > 0 && (
        <section aria-label="Not in the plan">
          <h2 className={heading}>Not in the plan</h2>
          <ul className={card}>
            {skipped.map((w) => (
              <li key={w.id} className={`px-4 py-3 ${row}`}>
                <p className="text-base leading-snug font-semibold">{w.wish}</p>
                {w.whereWhy && <p className="mt-0.5 text-sm leading-snug text-muted">{w.whereWhy}</p>}
                <div className="mt-2"><Choice label={`Add ${w.wish} to a day`} hideLabel value="" placeholder="Add to a day" onChange={(v) => actions.onIdeaToDay(w, Number(v))} options={dayOptions(trip.days, dayLabel)} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="In the plan">
        <h2 className={heading}>In the plan</h2>
        <ul className={card}>
          {planned.map((w) => (
            <li key={w.id} className={`px-4 py-3 ${row}`}>
              <p className="text-base leading-snug font-semibold">{w.wish}</p>
              {w.whereWhy && <p className="mt-0.5 text-sm leading-snug text-muted">{w.whereWhy}</p>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Checks({ problems, actions }: { problems: Problem[]; actions: ListActions }) {
  if (!problems.length) return <p className="py-8 text-center font-medium text-muted">No problems found in the plan</p>
  return (
    <ul className={`${card} max-w-3xl`}>
      {problems.map((p, n) => (
        <li key={`${p.rule}-${n}`} className={row}>
          <button onClick={() => actions.onProblem(p)} className="press flex min-h-14 w-full items-start gap-3 px-4 py-3 text-left">
            <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${p.level === 'error' ? 'bg-hot' : 'bg-sun'}`} />
            <span className="min-w-0"><span className="block leading-snug font-semibold">{p.message}</span><span className="block text-[13px] font-semibold text-muted">{p.level === 'error' ? 'Needs fixing' : 'Worth a look'}</span></span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Deleted({ trip, actions }: { trip: Trip; actions: ListActions }) {
  if (!trip.deleted.length) return <p className="py-8 text-center font-medium text-muted">Nothing deleted</p>
  return (
    <ul className={`${card} max-w-2xl`}>
      {trip.deleted.map((d) => (
        <li key={d.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${row}`}>
          <div className="min-w-0"><p className="leading-snug font-semibold">{d.label}</p><p className="text-[13px] font-semibold text-muted">{d.from}</p></div>
          <button onClick={() => actions.onRestore(d)} className={small}>Restore</button>
        </li>
      ))}
    </ul>
  )
}

function Flights({ trip }: { trip: Trip }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {trip.flights.map((f) => (
        <article key={f.id} aria-label={f.flightNumber} className="ticket rounded-card bg-card px-5 py-4">
          <p className="flex justify-between gap-3 text-sm font-bold text-muted"><span>{f.flightNumber}, {f.airline}</span><span>{f.seat ? `Seat ${f.seat}` : ''}</span></p>
          <h2 className="mt-1 text-3xl font-extrabold tracking-tight">{f.from} to {f.to}</h2>
          <p className="mt-1 text-[15px] font-medium text-muted">Leaves {flightTime(f.depart, f.from)}</p>
          <p className="text-[15px] font-medium text-muted">Lands {flightTime(f.arrive, f.to)}</p>
          {flightSearch(trip, [f]) && <div className="mt-3"><FlightLinks search={flightSearch(trip, [f])!} /></div>}
        </article>
      ))}
    </div>
  )
}

export function Lists({ trip, who, now, segment, actions }: { trip: Trip; who: string; now: number; segment: Segment; actions: ListActions }) {
  const left = trip.bookings.filter((b) => !b.booked).length
  const problems = validate(trip, localDate(now, trip.timeZone))
  const counts: Record<Segment, number> = {
    Stays: stayChoices(trip).filter((c) => !c.booked).length,
    Bookings: left,
    Docs: trip.documents.length,
    Checklist: trip.checklist.filter((c) => !c.done).length,
    Ideas: trip.wishlist.filter((w) => w.inPlan !== 'In plan').length,
    Flights: trip.flights.length,
    Checks: problems.length,
    Deleted: trip.deleted.length,
  }
  const shown = SEGMENTS.filter((s) => s !== 'Deleted' || trip.deleted.length > 0 || segment === 'Deleted')
  return (
    <main className="pt-safe scroller h-full">
      <div className="mx-auto max-w-7xl px-4 pb-28 md:px-6 md:pb-8">
        <h1 className="pt-4 text-[44px] leading-none font-extrabold tracking-tight">To do</h1>
        <nav aria-label="Lists" className="pager sticky top-0 z-[2] -mx-4 flex gap-1.5 overflow-x-auto bg-paper px-4 py-3 md:mx-0 md:px-0">
          {shown.map((s) => (
            <a key={s} href={`#Lists/${s}`} aria-current={s === segment ? 'page' : undefined} className={`press flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ${s === segment ? 'bg-teal text-on-teal' : 'bg-card text-muted'}`}>
              {s}<span className="opacity-70">{counts[s]}</span>
            </a>
          ))}
        </nav>
        {segment === 'Stays' && <Stays trip={trip} who={who} actions={actions} />}
        {segment === 'Bookings' && <Bookings trip={trip} now={now} actions={actions} />}
        {segment === 'Docs' && <DocList trip={trip} onOpen={actions.onDoc} onAdd={() => actions.onAddDoc()} />}
        {segment === 'Checklist' && <Checklist trip={trip} actions={actions} />}
        {segment === 'Ideas' && <Ideas trip={trip} actions={actions} />}
        {segment === 'Flights' && <Flights trip={trip} />}
        {segment === 'Checks' && <Checks problems={problems} actions={actions} />}
        {segment === 'Deleted' && <Deleted trip={trip} actions={actions} />}
      </div>
    </main>
  )
}

