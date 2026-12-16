// Everything still to sort out, one list at a time: stays, bookings, checklist, ideas and flights.
import { VIEW } from '../lib/view'
import { useEffect, useState } from 'react'
import { stayCost } from '../../shared/budget'
import { stayChoices, type StayChoice } from '../../shared/decide'
import { dueLabel } from '../../shared/checklist'
import { dayLabel, localDate } from '../../shared/time'
import { type Booking, type ChecklistItem, type DeletedRow, type Stay, type Trip, type Wish } from '../../shared/trip'
import { validate, type Problem } from '../../shared/validate'
import { flightTime } from '../../shared/wallet'
import { Countdown } from '../components/Countdown'
import { lastReveal, REVEAL_EVENT } from '../lib/reveal'
import { Icon } from '../components/Icon'
import { StateCircle, Tick } from '../components/ItemRow'
import { KIND_ICON } from '../components/OptionCard'
import { Amount } from '../components/Amount'
import { FlightLinks } from '../components/FlightLinks'
import { usePeople } from '../lib/people'
import { codesFor } from '../../shared/people'
import { bookingFlights, flightSearch } from '../../shared/links'
import { bookingGroup, CATEGORIES, deadlineTag, groupedBookings, groupOfChip, type Category } from '../../shared/booking'
import { driveTime, optionLegs, type Lines } from '../../shared/map'
import { Chip, OptionCard } from '../components/OptionCard'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { BookingTag } from '../components/BookingTag'
import { Progress } from '../components/Progress'
import { Choice, dayOptions } from '../components/Choice'
import { docsFor, hasOfflineDoc, bookingLinks } from '../../shared/documents'
import type { TripDocument } from '../../shared/trip'
import { DocLinks, DocList } from '../components/Documents'

// To book is one tab with a chip per category; All is the Bookings page. Docs, Checks and Deleted are
// still pages of their own, reached from links, the bell and search rather than tabs.
export const SEGMENTS = ['Bookings', 'Flights', 'Stays', 'Car', 'Activities', 'Dining', 'Visas', 'Checklist', 'Ideas', 'Docs', 'Checks', 'Deleted'] as const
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
const primary = 'press inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-hot px-4 text-sm font-bold text-white'

/** A square button with an icon only; its name is read out and shown on hover. */
function IconButton({ icon, label, onClick, pressed, expanded }: { icon: string; label: string; onClick: () => void; pressed?: boolean; expanded?: boolean }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} aria-pressed={pressed} aria-expanded={expanded} className={`${small} w-11 px-0 ${pressed ? 'border-hot text-hot' : ''}`}>
      <span className={expanded ? 'rotate-180' : ''}><Icon name={icon} size={18} filled={pressed} /></span>
    </button>
  )
}

const CHIP_ICON: Record<Category, string> = { Visas: 'passport', Flights: 'plane', Stays: 'stays', Car: 'car', Activities: 'adventure', Dining: 'meal' }

const daysWord = (n: number) => `${n} night${n === 1 ? '' : 's'}`

function BookedBadge({ trip, booking }: { trip: Trip; booking: Booking }) {
  const hasFile = hasOfflineDoc(trip, booking.id)
  const { email } = bookingLinks(trip, booking.id)
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
      <span className="inline-flex h-6 items-center gap-1 rounded-full bg-ok px-2.5 text-[12px] text-on-ok"><Icon name="check" size={13} />Booked</span>
      {booking.confirmation && <span className="font-mono">{booking.confirmation}</span>}
      {booking.bookedBy && <span className="font-semibold text-muted">by {booking.bookedBy}</span>}
      {!hasFile && <span className="inline-flex h-6 items-center gap-1 rounded-full bg-hot/12 px-2.5 text-[12px] text-hot"><Icon name="offline" size={13} />No offline file</span>}
      {email && <a href={email} target="_blank" rel="noreferrer" className="press -my-2 inline-flex min-h-11 items-center gap-1 text-[13px] text-teal"><Icon name="mail" size={15} />Open email</a>}
    </p>
  )
}

function StayStatus({ trip, stay }: { trip: Trip; stay: Stay }) {
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  if (booking?.booked) return <BookedBadge trip={trip} booking={booking} />
  return <p><span className="inline-flex h-6 items-center rounded-full border-2 border-hot px-2.5 text-[12px] font-bold text-hot">Not booked yet</span></p>
}

function cancelChip(cancelBy: string, refundable: boolean | null) {
  if (cancelBy) return <Chip icon="calendar" tone="good">Free cancel to {dayLabel(cancelBy)}</Chip>
  if (refundable === true) return <Chip icon="undo" tone="good">Free cancel</Chip>
  if (refundable === false) return <Chip icon="undo" tone="warn">Non-refundable</Chip>
  return null
}

export function StayCard({ trip, stay, who, lines, canChoose, actions, isPlan = false }: { trip: Trip; stay: Stay; who: string; lines: Lines; canChoose: boolean; actions: ListActions; isPlan?: boolean }) {
  const total = stayCost(stay)
  const liked = stay.votes.includes(who)
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  const hasFile = booking ? hasOfflineDoc(trip, booking.id) : true
  const docs = booking ? docsFor(trip, booking.id, stay.id) : []
  const leg = optionLegs(trip).find((l) => l.stayId === stay.id)
  const drive = leg && lines[leg.key]
  return (
    <OptionCard
      tripId={trip.id} rowId={stay.id} name={stay.place} kind={stay.kind} link={stay.link} research={stay.research} rating={stay.rating}
      why={stay.why} amenities={stay.amenities} tip={stay.tip} pick={isPlan}
      status={isPlan ? <StayStatus trip={trip} stay={stay} /> : undefined}
      chips={<>
        {total ? <Chip label="Total price"><Amount trip={trip} amount={total} currency={stay.currency} /></Chip> : <Chip>Price by quote</Chip>}
        {cancelChip(stay.cancelBy, stay.refundable)}
        {drive && leg && <Chip icon="car" label={`${driveTime(drive.minutes)} drive to ${leg.to.name}`}>{driveTime(drive.minutes)} to {leg.to.name}</Chip>}
        {stay.votes.length > 0 && <Chip icon="heart" tone="warn" label={`Liked by ${stay.votes.join(' and ')}`}>{stay.votes.join(' and ')}</Chip>}
      </>}
      actions={<>
        {isPlan && booking && !booking.booked && <button data-edit onClick={() => actions.onBookFlow(booking.id)} className={primary}><Icon name="ticket" size={17} />Book</button>}
        {isPlan && booking?.booked && !hasFile && <button data-edit onClick={() => actions.onAddDoc(booking.id)} className={`${small} border-teal text-teal`}><Icon name="upload" size={16} />Add confirmation file</button>}
        {isPlan && booking?.booked && <button data-edit onClick={() => actions.onBooked(booking)} className={small}><Icon name="undo" size={16} />Undo booking</button>}
        {canChoose && <button data-edit onClick={() => actions.onChoose(stay)} className={primary}><Icon name="check" size={17} />Choose</button>}
        {!VIEW && <IconButton icon="heart" label={liked ? `Unlike ${stay.place}` : `Like ${stay.place}`} pressed={liked} onClick={() => actions.onLike(stay)} />}
        {stay.placeId && <IconButton icon="pin" label={`Show ${stay.place} on the map`} onClick={() => actions.onShow(stay.placeId)} />}
      </>}
    >
      {docs.length > 0 && <DocLinks docs={docs} onOpen={actions.onDoc} />}
    </OptionCard>
  )
}


/** One slim line per booking or town, with the Plan tab's status circle (green tick booked, orange
 * ring to book, dashed optional). Tap it to open the full card underneath (Parth, 26 Nov 2026). */
function SlimRow({ id, icon, state, title, sub, open, onToggle, children, stayIds }: { id: string; icon: string; state: 'booked' | 'todo' | 'optional'; title: string; sub: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode; stayIds?: string }) {
  // The view-only copy shows each row as it stands, with nothing to open (Parth, 16 Dec 2026).
  if (VIEW) {
    return (
      <li data-row-slim={id} data-stay-ids={stayIds} className="scroll-mt-28 border-b border-line last:border-b-0">
        <div className="flex min-h-16 w-full items-center gap-3 px-3 py-2">
          <StateCircle state={state} icon={icon} />
          <span className="min-w-0 flex-1">
            <span className={`block text-[15px] leading-snug font-semibold ${state === 'booked' ? 'text-muted' : ''}`}>{title}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-muted">{sub}</span>
          </span>
        </div>
      </li>
    )
  }
  return (
    <li data-row-slim={id} data-stay-ids={stayIds} className="scroll-mt-28 border-b border-line last:border-b-0">
      <button onClick={onToggle} aria-expanded={open} className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left">
        <StateCircle state={state} icon={icon} />
        <span className="min-w-0 flex-1">
          <span className={`block text-[15px] leading-snug font-semibold ${state === 'booked' ? 'text-muted' : ''}`}>{title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-muted">{sub}</span>
        </span>
        <span className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={18} /></span>
      </button>
      {open && <div className="px-2 pb-3">{children}</div>}
    </li>
  )
}

/** A town's stay as one slim row; open it to compare and choose its options. */
function StayTown({ trip, choice, who, lines, actions, open, onToggle }: { trip: Trip; choice: StayChoice; who: string; lines: Lines; actions: ListActions; open: boolean; onToggle: () => void }) {
  const others = choice.options.filter((s) => s.id !== choice.plan?.id).sort((a, b) => b.votes.length - a.votes.length || (stayCost(a) || Infinity) - (stayCost(b) || Infinity))
  const count = others.length + (choice.plan ? 1 : 0)
  const booking = choice.plan ? trip.bookings.find((b) => b.id === choice.plan!.bookingId) : undefined
  return (
    <SlimRow id={`town:${choice.base}`} stayIds={choice.options.map((s) => s.id).join(' ')} icon={KIND_ICON[choice.plan?.kind ?? ''] ?? 'stays'} state={choice.booked ? 'booked' : 'todo'}
      title={choice.plan ? `${choice.base}: ${choice.plan.place}` : `${choice.base}: choose a stay`}
      sub={<>{dayLabel(choice.checkIn)}, {daysWord(choice.nights)}{!choice.booked && count > 1 ? <span>· {count} options</span> : null}{booking?.costTotal ? <span>· <Amount trip={trip} amount={booking.costTotal} currency={booking.currency} /></span> : null}</>}
      open={open} onToggle={onToggle}>
      <div className="-mx-2 flex snap-x snap-mandatory scroll-px-4 items-stretch gap-3 overflow-x-auto px-4 pt-0.5 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-3">
        {choice.plan && <StayCard trip={trip} stay={choice.plan} who={who} lines={lines} canChoose={false} actions={actions} isPlan />}
        {others.map((s) => <StayCard key={s.id} trip={trip} stay={s} who={who} lines={lines} canChoose={!choice.booked} actions={actions} />)}
      </div>
    </SlimRow>
  )
}


/** A booking for a stay borrows that stay's photos and research. */
function bookingView(trip: Trip, b: Booking) {
  const stay = trip.stays.find((s) => s.bookingId === b.id)
  const research = b.research.photos.length || !stay ? b.research : { ...stay.research, ...(b.research.pros.length ? { pros: b.research.pros, cons: b.research.cons } : {}) }
  const kind = b.kind || (stay ? stay.kind || 'Stay' : bookingGroup(trip, b) === 'Flights' ? 'Flight' : bookingGroup(trip, b) === 'Car' ? 'Car' : bookingGroup(trip, b) === 'Dining' ? 'Dining' : '')
  return { research, kind, why: b.why || stay?.why || '', rating: b.rating || stay?.rating || '' }
}

function BookingCard({ trip, booking, today, now, onJustBooked, actions, full = false }: { trip: Trip; booking: Booking; today: string; now: number; onJustBooked: () => void; actions: ListActions; full?: boolean }) {
  const [open, setOpen] = useState(false)
  const search = flightSearch(trip, bookingFlights(trip, booking.id))
  const [people] = usePeople()
  const codes = codesFor(people, booking.what)
  const docs = docsFor(trip, booking.id)
  const hasFile = hasOfflineDoc(trip, booking.id)
  const tag = deadlineTag(booking, today, now)
  const view = bookingView(trip, booking)
  const legs = bookingFlights(trip, booking.id)
  // Marking it booked opens the details, so the confirmation number can go straight in.
  const mark = () => {
    if (!booking.booked) {
      setOpen(true)
      onJustBooked()
    }
    actions.onBooked(booking)
  }
  return (
    <OptionCard
      tripId={trip.id} rowId={booking.id} name={booking.what} kind={view.kind} link={booking.link} research={view.research} rating={view.rating} why={view.why} full={full}
      status={booking.booked
        ? <BookedBadge trip={trip} booking={booking} />
        : <p className="flex flex-wrap items-center gap-2"><span className="inline-flex h-6 items-center rounded-full border-2 border-hot px-2.5 text-[12px] font-bold text-hot">Not booked yet</span><BookingTag tag={tag} /></p>}
      chips={<>
        {booking.costTotal ? <Chip label="Cost"><Amount trip={trip} amount={booking.costTotal} currency={booking.currency} /></Chip> : null}
        {booking.cancelBy && <Chip icon="calendar" tone="good">Free cancel to {dayLabel(booking.cancelBy)}</Chip>}
        {booking.forWhen && <Chip icon="calendar">{booking.forWhen}</Chip>}
      </>}
      actions={<>
        {!booking.booked && <button data-edit onClick={() => actions.onBookFlow(booking.id)} className={primary}><Icon name="ticket" size={17} />Book</button>}
        {booking.booked && !hasFile && <button data-edit onClick={() => actions.onAddDoc(booking.id)} className={`${small} border-teal text-teal`}><Icon name="upload" size={16} />Add confirmation file</button>}
        <button data-edit onClick={mark} aria-pressed={booking.booked} aria-label={booking.booked ? undefined : `Mark booked: ${booking.what}`} className={`${small} ${booking.booked ? '' : 'border-ok text-ok'}`}><Icon name={booking.booked ? 'undo' : 'check'} size={16} />{booking.booked ? 'Undo booking' : 'Mark booked'}</button>
        <IconButton icon="chevron" label={open ? 'Hide details' : 'Details'} expanded={open} onClick={() => setOpen(!open)} />
      </>}
    >
      {legs.length > 0 && (
        <ul className="grid gap-1">
          {legs.map((f) => (
            <li key={f.id} data-row={f.id} className="ticket rounded-xl bg-paper px-3 py-2 text-[13px] leading-snug">
              <p className="flex justify-between gap-2 font-bold"><span>{f.flightNumber} · {f.from} to {f.to}</span>{f.seat && <span className="font-semibold text-muted">{f.seat}</span>}</p>
              <p className="font-medium text-muted">{flightTime(f.depart, f.from)}, lands {flightTime(f.arrive, f.to)}</p>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className="grid gap-2 border-t-2 border-dashed border-line pt-3">
          {booking.terms && <p className="text-sm leading-snug text-muted">{booking.terms}</p>}
          <label data-edit className="text-sm text-muted">
            Confirmation number
            <input key={booking.confirmation} defaultValue={booking.confirmation} autoComplete="off" onBlur={(e) => e.target.value !== booking.confirmation && actions.onConfirm(booking, e.target.value.trim())} className="mt-1 min-h-11 w-full rounded-xl border-2 border-line bg-paper px-3 font-medium text-ink" />
          </label>
          {search && <FlightLinks search={search} />}
          <DocLinks docs={docs} onOpen={actions.onDoc} />
          {booking.booked && !hasFile && (
            <p className="text-[13px] font-semibold text-hot">{docs.length ? 'Only a web link is attached. Upload a PDF or photo for no signal.' : 'No offline confirmation file yet. Upload a PDF or photo for no signal.'}</p>
          )}
          <button data-edit onClick={() => actions.onAddDoc(booking.id)} className="press min-h-11 justify-self-start text-sm font-bold text-teal">Add a document</button>
          {codes.map(({ person, code }) => (
            <p key={code.id} className="rounded-xl bg-paper px-3 py-2 text-sm"><span className="font-semibold text-muted">{code.label}{people.length > 1 ? `, ${person}'s` : ''}: </span><span className="font-mono font-bold select-text">{code.code}</span>{code.notes ? <span className="text-muted">. {code.notes}</span> : null}</p>
          ))}
        </div>
      )}
    </OptionCard>
  )
}

function Bookings({ trip, who, now, only, actions }: { trip: Trip; who: string; now: number; only?: Category; actions: ListActions }) {
  const today = localDate(now, trip.timeZone)
  // A booking stays where it is until you leave this list, so its confirmation can be typed in.
  const [justBooked, setJustBooked] = useState<string[]>([])
  const settled = (b: Booking) => b.booked && !justBooked.includes(b.id)
  const onStay = (b: Booking) => trip.stays.some((s) => s.bookingId === b.id)
  const groups = groupedBookings(trip)
    .filter((g) => !only || g.group === groupOfChip(only))
    .map((g) => ({ ...g, bookings: [...g.bookings].sort((a, b) => Number(settled(a)) - Number(settled(b)) || (a.bookBy || '9999').localeCompare(b.bookBy || '9999')) }))
  const inView = only ? trip.bookings.filter((b) => bookingGroup(trip, b) === groupOfChip(only)) : trip.bookings
  const left = inView.filter((b) => !b.booked).length
  const stays = stayChoices(trip)
  const showStays = !only || only === 'Stays'
  const loose = trip.flights.filter((f) => !f.bookingId || !trip.bookings.some((b) => b.id === f.bookingId))
  const stored = useLiveQuery(() => db.lines.get(trip.id), [trip.id])
  const lines = stored?.lines ?? {}
  // Every row is slim until opened; one button opens or closes them all.
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const rowIds = [
    ...groups.flatMap((g) => (g.group === 'Stays' ? g.bookings.filter((b) => !onStay(b)) : g.bookings).map((b) => b.id)),
    ...(showStays ? stays.map((c) => `town:${c.base}`) : []),
  ]
  const allOpen = rowIds.length > 0 && rowIds.every((id) => open.has(id))
  // A night on Plan or Trip links to Lists/Stays/<stay>: open that town so it can be shown.
  useEffect(() => {
    const go = () => {
      const id = location.hash.split('/')[2]
      const town = id && stays.find((c) => c.options.some((s) => s.id === id))
      if (town) setOpen((o) => new Set(o).add(`town:${town.base}`))
    }
    go()
    addEventListener('hashchange', go)
    // Search asks for a row by id: open the booking, or the town that holds the stay.
    const ask = (e: Event) => {
      const id = (e as CustomEvent<string>).detail
      const town = stays.find((c) => c.options.some((s) => s.id === id || s.bookingId === id))
      setOpen((o) => new Set(o).add(town ? `town:${town.base}` : id))
    }
    addEventListener(REVEAL_EVENT, ask)
    if (lastReveal.id && Date.now() - lastReveal.at < 3000) ask(new CustomEvent(REVEAL_EVENT, { detail: lastReveal.id }))
    return () => { removeEventListener('hashchange', go); removeEventListener(REVEAL_EVENT, ask) }
  }, [stays.map((c) => c.base).join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const bookingRow = (b: Booking) => {
    const view = bookingView(trip, b)
    const tag = deadlineTag(b, today, now)
    return (
      <SlimRow key={b.id} id={b.id} icon={KIND_ICON[view.kind] ?? 'flag'} state={b.booked ? 'booked' : b.priority === 'Optional' ? 'optional' : 'todo'} title={b.what}
        sub={<>{!b.booked && <BookingTag tag={tag} />}{b.forWhen && <span>{b.forWhen}</span>}{b.costTotal ? <Amount trip={trip} amount={b.costTotal} currency={b.currency} /> : null}{b.booked && b.confirmation && <span className="font-mono">{b.confirmation}</span>}</>}
        open={open.has(b.id)} onToggle={() => toggle(b.id)}>
        <BookingCard full trip={trip} booking={b} today={today} now={now} onJustBooked={() => setJustBooked([...justBooked, b.id])} actions={actions} />
      </SlimRow>
    )
  }
  const list = (label: string, booked: number, total: number, rows: React.ReactNode) => (
    <section aria-label={label} className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h2 className="text-xl font-extrabold tracking-tight">{label}</h2>
        {!only && <p className="text-sm font-semibold text-muted">{booked === total ? 'All booked' : `${booked} of ${total} booked`}</p>}
      </div>
      <ul className="shadow-card rounded-card bg-card">{rows}</ul>
    </section>
  )
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:gap-6">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1"><Progress done={inView.length - left} total={inView.length} label={`${inView.length - left} of ${inView.length} booked`} /></div>
          {rowIds.length > 0 && !VIEW && (
            <button onClick={() => setOpen(allOpen ? new Set() : new Set(rowIds))} aria-pressed={allOpen} className={`${small} shrink-0`}>
              <span className={allOpen ? 'rotate-180' : ''}><Icon name="chevron" size={16} /></span>{allOpen ? 'Collapse all' : 'Expand all'}
            </button>
          )}
        </div>
        {left > 0 && !only && (
          <button data-edit onClick={() => actions.onBookFlow()} className="press shadow-card flex min-h-12 items-center justify-between gap-3 rounded-card bg-hot px-4 text-left font-bold text-white md:min-w-56">
            <span>Book next, one at a time</span>
            <Icon name="arrow" size={22} />
          </button>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2 xl:gap-6">
      {groups.map(({ group, bookings }) => {
        // Bookings for a stay show in their town's row.
        const cards = group === 'Stays' ? bookings.filter((b) => !onStay(b)) : bookings
        const staysBlock = group === 'Stays' && showStays
        const townsBooked = stays.filter((c) => c.booked).length
        return (
          <div key={group} className="grid grid-cols-[minmax(0,1fr)] gap-5">
            {staysBlock && list('Stays', townsBooked, stays.length, stays.map((c) => <StayTown key={c.base} trip={trip} choice={c} who={who} lines={lines} actions={actions} open={open.has(`town:${c.base}`)} onToggle={() => toggle(`town:${c.base}`)} />))}
            {cards.length > 0 && list(group === 'Stays' ? 'Other stay bookings' : group, cards.filter((b) => b.booked).length, cards.length, cards.map(bookingRow))}
          </div>
        )
      })}
      {only === 'Stays' && !groups.length && stays.length > 0 && list('Stays', stays.filter((c) => c.booked).length, stays.length, stays.map((c) => <StayTown key={c.base} trip={trip} choice={c} who={who} lines={lines} actions={actions} open={open.has(`town:${c.base}`)} onToggle={() => toggle(`town:${c.base}`)} />))}
      </div>
      {only === 'Flights' && loose.length > 0 && <Flights trip={{ ...trip, flights: loose }} />}
    </div>
  )
}

function Checklist({ trip, actions }: { trip: Trip; actions: ListActions }) {
  const categories = [...new Set(trip.checklist.map((c) => c.category))]
  const left = trip.checklist.filter((c) => !c.done).length
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
      <form
        className="flex gap-2 lg:col-span-2"
        data-edit
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const data = new FormData(form)
          actions.onAddChecklist(String(data.get('task')).trim(), String(data.get('category')))
          form.reset()
        }}
      >
        <input name="task" required aria-label="New checklist item" placeholder="Add to the list" autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-card px-3 font-medium text-ink" />
        <div className="w-36 shrink-0 sm:w-44"><Choice label="Category" hideLabel name="category" variant="list" defaultValue={categories[0]} options={categories.map((c) => ({ value: c, label: c }))} /></div>
        <button aria-label="Add to the list" className="press flex size-11 shrink-0 items-center justify-center rounded-xl bg-hot text-white"><Icon name="plus" size={20} /></button>
      </form>
      <div className="lg:col-span-2"><Progress done={trip.checklist.length - left} total={trip.checklist.length} label={left ? `${trip.checklist.length - left} of ${trip.checklist.length} done` : 'All done'} /></div>
      {categories.map((category) => (
        <section key={category} aria-label={category}>
          <h2 className={heading}>{category}</h2>
          <ul className={card}>
            {trip.checklist.filter((c) => c.category === category).map((c) => {
              const due = dueLabel(c.due)
              return (
              <li key={c.id} data-row={c.id} className={`flex items-stretch ${row}`}>
                <Tick done={c.done} label={c.task} onTick={() => actions.onChecklist(c)} />
                <div className="min-h-12 min-w-0 flex-1 py-2.5 pr-2">
                  <p className={`text-[15px] leading-snug font-semibold ${c.done ? 'text-muted' : ''}`}>{c.task}</p>
                  {(due || c.notes) && <p className="mt-0.5 text-[13px] leading-snug font-medium text-muted">{[due && `By ${due}`, c.notes].filter(Boolean).join('. ')}</p>}
                </div>
                {c.link && <a href={c.link} target="_blank" rel="noreferrer" aria-label={`Open the link for ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-teal"><Icon name="link" size={18} /></a>}
                <button data-edit onClick={() => actions.onDeleteCheck(c)} aria-label={`Delete ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-muted"><Icon name="close" size={16} /></button>
              </li>
              )
            })}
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
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
      {skipped.length > 0 && (
        <section aria-label="Not in the plan">
          <h2 className={heading}>Not in the plan</h2>
          <ul className={card}>
            {skipped.map((w) => (
              <li key={w.id} data-row={w.id} className={`px-3.5 py-2.5 ${row}`}>
                <p className="text-[15px] leading-snug font-semibold">{w.wish}</p>
                {w.whereWhy && <p className="mt-0.5 text-sm leading-snug text-muted">{w.whereWhy}</p>}
                <div data-edit className="mt-2"><Choice label={`Add ${w.wish} to a day`} hideLabel value="" placeholder="Add to a day" onChange={(v) => actions.onIdeaToDay(w, Number(v))} options={dayOptions(trip.days, dayLabel)} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="In the plan">
        <h2 className={heading}>In the plan</h2>
        <ul className={card}>
          {planned.map((w) => (
            <li key={w.id} data-row={w.id} className={`px-3.5 py-2.5 ${row}`}>
              <p className="text-[15px] leading-snug font-semibold">{w.wish}</p>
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
          <button onClick={() => actions.onProblem(p)} className="press flex min-h-12 w-full items-start gap-3 px-3.5 py-2.5 text-left">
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
        <li key={d.id} data-row={d.id} className={`flex items-center justify-between gap-3 px-3.5 py-2 ${row}`}>
          <div className="min-w-0"><p className="leading-snug font-semibold">{d.label}</p><p className="text-[13px] font-semibold text-muted">{d.from}</p></div>
          <button data-edit onClick={() => actions.onRestore(d)} className={small}>Restore</button>
        </li>
      ))}
    </ul>
  )
}

function Flights({ trip }: { trip: Trip }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {trip.flights.map((f) => (
        <article key={f.id} data-row={f.id} aria-label={f.flightNumber} className="ticket rounded-card bg-card px-4 py-3">
          <p className="flex justify-between gap-3 text-sm font-bold text-muted"><span>{f.flightNumber}, {f.airline}</span><span>{f.seat ? `Seat ${f.seat}` : ''}</span></p>
          <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight">{f.from} to {f.to}</h2>
          <p className="mt-0.5 text-[15px] font-medium text-muted">Leaves {flightTime(f.depart, f.from)}</p>
          <p className="text-[15px] font-medium text-muted">Lands {flightTime(f.arrive, f.to)}</p>
          {flightSearch(trip, [f]) && <div className="mt-2"><FlightLinks search={flightSearch(trip, [f])!} /></div>}
        </article>
      ))}
    </div>
  )
}

const BOOK = new Set<Segment>(['Bookings', ...CATEGORIES])
const chipOf = (s: Segment): Category | undefined => (s === 'Bookings' ? undefined : (CATEGORIES as readonly string[]).includes(s) ? (s as Category) : undefined)

export function Lists({ trip, who, now, segment, actions }: { trip: Trip; who: string; now: number; segment: Segment; actions: ListActions }) {
  const problems = validate(trip, localDate(now, trip.timeZone))
  const leftIn = (c?: Category) => trip.bookings.filter((b) => !b.booked && (!c || bookingGroup(trip, b) === groupOfChip(c))).length
  const stayLeft = stayChoices(trip).filter((c) => !c.booked).length
  const chips = CATEGORIES.filter((c) => c === 'Stays' ? stayChoices(trip).length > 0 : trip.bookings.some((b) => bookingGroup(trip, b) === groupOfChip(c)))
  const tabs: { label: string; href: Segment; count: number; on: boolean }[] = [
    { label: 'To book', href: 'Bookings', count: leftIn(), on: BOOK.has(segment) },
    { label: 'Checklist', href: 'Checklist', count: trip.checklist.filter((c) => !c.done).length, on: segment === 'Checklist' },
    { label: 'Ideas', href: 'Ideas', count: trip.wishlist.filter((w) => w.inPlan !== 'In plan').length, on: segment === 'Ideas' },
  ]
  const extra = { Docs: 'Documents', Checks: 'Plan checks', Deleted: 'Deleted' } as const
  // A night on the Plan or Trip tab links to Lists/Stays/<stay>: open at that night's options and
  // light them up once, so it's clear which night you came from.
  useEffect(() => {
    const go = () => {
      const id = location.hash.split('/')[2]
      if (!location.hash.startsWith('#Lists/Stays/') || !id) return
      // A moment's wait: the To do tab may only just be showing.
      setTimeout(() => {
        const group = document.querySelector<HTMLElement>(`[data-stay-ids~="${CSS.escape(id)}"]`)
        if (!group) return
        group.scrollIntoView({ block: 'start', behavior: 'smooth' })
        group.classList.remove('found')
        void group.offsetWidth
        group.classList.add('found')
      }, 150)
    }
    go()
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  // The chosen chip may sit past the edge on a phone, so bring it into view.
  useEffect(() => {
    document.querySelector('nav[aria-label="Categories"] [aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [segment])
  const pill = (on: boolean) => `press flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ${on ? 'bg-teal text-on-teal' : 'bg-card text-muted'}`
  return (
    <main className="pt-safe scroller h-full">
      <div className="px-(--gutter) pb-28 md:pb-6">
        <h1 className="pt-3 text-[30px] leading-tight font-extrabold tracking-tight">{segment in extra ? extra[segment as keyof typeof extra] : 'To do'}</h1>
        {!(segment in extra) && <Countdown trip={trip} now={now} />}
        <nav aria-label="Lists" className="pager sticky top-0 z-[2] -mx-(--gutter) flex gap-1.5 overflow-x-auto bg-paper px-(--gutter) pt-1.5 pb-1">
          {tabs.map((t) => (
            <a key={t.label} href={`#Lists/${t.href}`} aria-current={t.on ? 'page' : undefined} className={pill(t.on)}>
              {t.label}<span className="opacity-70">{t.count}</span>
            </a>
          ))}
        </nav>
        {BOOK.has(segment) && !VIEW && (
          <nav aria-label="Categories" className="pager -mx-(--gutter) mb-1 flex gap-1.5 overflow-x-auto px-(--gutter) py-1.5">
            {[undefined, ...chips].map((c) => {
              const on = chipOf(segment) === c
              const n = c === 'Stays' ? stayLeft : leftIn(c)
              return (
                <a key={c ?? 'All'} href={`#Lists/${c ?? 'Bookings'}`} aria-current={on ? 'page' : undefined} className={`press flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-2 px-3 text-[13px] font-bold ${on ? 'border-ink bg-ink text-paper' : 'border-line text-muted'}`}>
                  {c ? <Icon name={CHIP_ICON[c]} size={15} /> : null}{c ?? 'All'}{n > 0 && <span className="opacity-70">{n}</span>}
                </a>
              )
            })}
          </nav>
        )}
        {BOOK.has(segment) && <Bookings trip={trip} who={who} now={now} only={chipOf(segment)} actions={actions} />}
        {segment === 'Docs' && <DocList trip={trip} onOpen={actions.onDoc} onAdd={() => actions.onAddDoc()} />}
        {segment === 'Checklist' && <Checklist trip={trip} actions={actions} />}
        {segment === 'Ideas' && <Ideas trip={trip} actions={actions} />}
        {segment === 'Checks' && <Checks problems={problems} actions={actions} />}
        {segment === 'Deleted' && <Deleted trip={trip} actions={actions} />}
        {!VIEW && <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm font-semibold text-muted">
          <a href="#Lists/Docs" className="press inline-flex min-h-11 items-center gap-1.5"><Icon name="doc" size={16} />Documents {trip.documents.length}</a>
          {problems.length > 0 && <a href="#Lists/Checks" className="press inline-flex min-h-11 items-center gap-1.5"><Icon name="info" size={16} />Plan checks {problems.length}</a>}
          {trip.deleted.length > 0 && <a href="#Lists/Deleted" className="press inline-flex min-h-11 items-center gap-1.5"><Icon name="undo" size={16} />Deleted {trip.deleted.length}</a>}
        </p>}
      </div>
    </main>
  )
}
