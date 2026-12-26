// Everything you book, in one place with two halves: what's left to book, and what's booked, with
// the codes and files to show at a counter. Both halves work with no signal.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { BOOKING_GROUPS, bookingGroup, deadlineTag, groupOfChip, CATEGORIES, type Category } from '../../shared/booking'
import { stayCost } from '../../shared/budget'
import { docsFor, hasOfflineDoc, onDocCacheChange, savedDocFiles } from '../../shared/documents'
import { bookingFlights, flightSearch } from '../../shared/links'
import { driveTime, optionLegs, type Lines } from '../../shared/map'
import { codesFor } from '../../shared/people'
import { dayLabel, localDate } from '../../shared/time'
import type { Booking, Flight, Stay, Trip, TripDocument } from '../../shared/trip'
import { bookingRows, flightTime, walletSubtitle, type BookingRow } from '../../shared/wallet'
import { Amount } from '../components/Amount'
import { BookingFacts } from '../components/BookingFacts'
import { BookingTag } from '../components/BookingTag'
import { DocLinks, DocList } from '../components/Documents'
import { FlightLinks } from '../components/FlightLinks'
import { Icon } from '../components/Icon'
import { StateCircle } from '../components/ItemRow'
import { Chip, KIND_ICON, OptionCard } from '../components/OptionCard'
import { Progress } from '../components/Progress'
import { Page, Parts, ui } from '../components/ui'
import { db } from '../lib/db'
import { usePeople } from '../lib/people'
import { lastReveal, reveal, REVEAL_EVENT } from '../lib/reveal'
import { VIEW } from '../lib/view'

export interface BookingActions {
  onLike: (stay: Stay) => void
  onChoose: (stay: Stay) => void
  onShow: (placeId: string) => void
  onBooked: (b: Booking) => void
  /** Saves a code. On a row with no booking of its own, a flight keeps it. */
  onConfirm: (row: { bookingId: string; flightId: string; title: string }, code: string) => void
  onBookFlow: (bookingId?: string) => void
  onDoc: (d: TripDocument) => void
  onAddDoc: (linkTo?: string) => void
}

const NONE: ReadonlySet<string> = new Set()

/** Which files this phone holds, checked again whenever that can have changed. */
function useSavedDocs(docs: TripDocument[], given?: ReadonlySet<string> | null): ReadonlySet<string> | null {
  const key = [...new Set(docs.map((d) => d.file).filter(Boolean))].join('\0')
  const [saved, setSaved] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    if (given !== undefined || !key) return
    let active = true
    let seq = 0
    const files = key.split('\0').map((file) => ({ file }))
    const check = () => {
      const id = ++seq
      void savedDocFiles(files).then((set) => { if (active && id === seq) setSaved(set) })
    }
    const onVisible = () => { if (!document.hidden) check() }
    check()
    const off = onDocCacheChange(check)
    window.addEventListener('hashchange', check)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      off()
      window.removeEventListener('hashchange', check)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, given])
  if (given !== undefined) return given
  return key ? saved : NONE
}

const nightsWord = (n: number) => `${n} night${n === 1 ? '' : 's'}`

function cancelChip(cancelBy: string, refundable: boolean | null) {
  if (cancelBy) return <Chip icon="calendar" tone="good">Free cancel to {dayLabel(cancelBy)}</Chip>
  if (refundable === true) return <Chip icon="undo" tone="good">Free cancel</Chip>
  if (refundable === false) return <Chip icon="undo" tone="warn">Non-refundable</Chip>
  return null
}

/** One stay to compare in a town that isn't booked yet. */
export function StayCard({ trip, stay, who, lines, actions, isPlan = false }: { trip: Trip; stay: Stay; who: string; lines: Lines; actions: BookingActions; isPlan?: boolean }) {
  const total = stayCost(stay)
  const liked = stay.votes.includes(who)
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  const leg = optionLegs(trip).find((l) => l.stayId === stay.id)
  const drive = leg && lines[leg.key]
  return (
    <OptionCard
      tripId={trip.id} rowId={stay.id} name={stay.place} kind={stay.kind} link={stay.link} research={stay.research} rating={stay.rating}
      why={stay.why} amenities={stay.amenities} tip={stay.tip} pick={isPlan}
      chips={<>
        {total ? <Chip label="Total price"><Amount trip={trip} amount={total} currency={stay.currency} /></Chip> : <Chip>Price by quote</Chip>}
        {cancelChip(stay.cancelBy, stay.refundable)}
        {drive && leg && <Chip icon="car" label={`${driveTime(drive.minutes)} drive to ${leg.to.name}`}>{driveTime(drive.minutes)} to {leg.to.name}</Chip>}
        {stay.votes.length > 0 && <Chip icon="heart" label={`Liked by ${stay.votes.join(' and ')}`}>{stay.votes.join(' and ')}</Chip>}
      </>}
      actions={<>
        {isPlan && booking && <button data-edit onClick={() => actions.onBookFlow(booking.id)} className={`${ui.primary} flex-1`}><Icon name="ticket" size={17} />Book</button>}
        {!isPlan && <button data-edit onClick={() => actions.onChoose(stay)} className={`${ui.secondary} flex-1`}><Icon name="check" size={17} />Choose</button>}
        {!VIEW && <button onClick={() => actions.onLike(stay)} aria-pressed={liked} aria-label={liked ? `Unlike ${stay.place}` : `Like ${stay.place}`} className={ui.icon}><Icon name="heart" size={18} filled={liked} /></button>}
        {stay.placeId && <button onClick={() => actions.onShow(stay.placeId)} aria-label={`Show ${stay.place} on the map`} className={ui.icon}><Icon name="pin" size={18} /></button>}
      </>}
    >
      <DocLinks docs={docsFor(trip, stay.bookingId, stay.id)} onOpen={actions.onDoc} />
    </OptionCard>
  )
}

function Legs({ flights, code = '' }: { flights: Flight[]; /** The booking's own code, which a leg only repeats if it differs. */ code?: string }) {
  if (!flights.length) return null
  return (
    <ul className="rounded-xl bg-paper px-3">
      {flights.map((f) => (
        <li key={f.id} className={`py-2 text-[13px] leading-snug ${ui.row}`}>
          <p className="flex justify-between gap-2 text-[15px] font-bold"><span>{f.flightNumber} · {f.from} to {f.to}</span>{f.seat && <span className="font-semibold text-muted">Seat {f.seat}</span>}</p>
          {f.confirmation && f.confirmation !== code && <p className="font-mono font-bold select-text">{f.confirmation}</p>}
          <p className="font-medium text-muted">Leaves {flightTime(f.depart, f.from)}</p>
          <p className="font-medium text-muted">Lands {flightTime(f.arrive, f.to)}</p>
        </li>
      ))}
    </ul>
  )
}

/** Something still to book: what it is, by when, and the way to book it. */
function ToBook({ trip, booking, now, actions, onMark }: { trip: Trip; booking: Booking; now: number; actions: BookingActions; onMark: () => void }) {
  const [people] = usePeople()
  const legs = bookingFlights(trip, booking.id)
  const search = flightSearch(trip, legs)
  const group = bookingGroup(trip, booking)
  return (
    <OptionCard
      tripId={trip.id} rowId={booking.id} name={booking.what} kind={booking.kind || (group === 'Flights' ? 'Flight' : group === 'Car' ? 'Car' : group === 'Dining' ? 'Dining' : '')} link={booking.link} research={booking.research} rating={booking.rating} why={booking.why} full
      status={<BookingTag tag={deadlineTag(booking, localDate(now, trip.timeZone), now)} />}
      chips={<>
        {booking.costTotal ? <Chip label="Cost"><Amount trip={trip} amount={booking.costTotal} currency={booking.currency} /></Chip> : null}
        {booking.cancelBy && cancelChip(booking.cancelBy, null)}
      </>}
      actions={<>
        <button data-edit onClick={() => actions.onBookFlow(booking.id)} className={`${ui.primary} flex-1`}><Icon name="ticket" size={17} />Book</button>
        <button data-edit onClick={onMark} aria-label={`Mark booked: ${booking.what}`} className={ui.secondary}><Icon name="check" size={16} />Mark booked</button>
      </>}
    >
      <Legs flights={legs} />
      {booking.terms && <p className="text-sm leading-snug text-muted">{booking.terms}</p>}
      {search && <FlightLinks search={search} />}
      <DocLinks docs={docsFor(trip, booking.id)} onOpen={actions.onDoc} />
      {codesFor(people, booking.what).map(({ person, code }) => (
        <p key={code.id} className="rounded-xl bg-paper px-3 py-2 text-sm"><span className="font-semibold text-muted">{code.label}{people.length > 1 ? `, ${person}'s` : ''}: </span><span className="font-mono font-bold select-text">{code.code}</span>{code.notes ? <span className="text-muted">. {code.notes}</span> : null}</p>
      ))}
    </OptionCard>
  )
}

/** Something booked: the code to give at the desk, then the facts, the files and the way there. */
export function Booked({ trip, row, cachedFiles, now, actions }: { trip: Trip; row: BookingRow; cachedFiles: ReadonlySet<string> | null; now: number; actions: BookingActions }) {
  const { booking, stay, flights } = row
  const code = booking?.confirmation || flights.find((f) => f.confirmation)?.confirmation || ''
  const docs = docsFor(trip, ...row.ids)
  const place = stay && trip.places.find((p) => p.id === stay.placeId)
  const noFile = booking && !hasOfflineDoc(trip, booking.id)
  return (
    <div className="grid gap-3 px-1">
      {booking && <BookingFacts trip={trip} booking={booking} now={now} />}
      {!code && !VIEW && (
        <label data-edit className="text-sm text-muted">Confirmation number
          <input aria-label={`Confirmation number for ${titleOf(row)}`} autoComplete="off" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => e.target.value.trim() && actions.onConfirm({ bookingId: booking?.id ?? '', flightId: flights[0]?.id ?? '', title: titleOf(row) }, e.target.value.trim())} className={`mt-1 ${ui.field}`} />
        </label>
      )}
      <Legs flights={flights} code={booking?.confirmation} />
      {stay?.address && <p className="text-[15px] font-medium select-text">{stay.address}</p>}
      <DocLinks docs={docs} onOpen={actions.onDoc} cachedFiles={cachedFiles} />
      <div className="flex flex-wrap gap-2">
        {stay && <a data-full href={`https://maps.apple.com/?${place ? `ll=${place.lat},${place.lng}&` : ''}q=${encodeURIComponent(place ? stay.place : stay.address || `${stay.place} ${stay.base}`)}`} target="_blank" rel="noreferrer" className={ui.secondary}><Icon name="directions" size={17} />Directions</a>}
        {stay?.link && !booking?.link && <a href={stay.link} target="_blank" rel="noreferrer" className={ui.secondary}><Icon name="link" size={16} />Open booking</a>}
        {booking && noFile && <button data-edit onClick={() => actions.onAddDoc(booking.id)} className={ui.secondary}><Icon name="upload" size={16} />Add confirmation file</button>}
        {booking?.booked && <button data-edit onClick={() => actions.onBooked(booking)} className={`${ui.quiet} px-2`}><Icon name="undo" size={16} />Undo booking</button>}
      </div>
    </div>
  )
}

const titleOf = (r: BookingRow) => (r.town && !r.booked ? (r.stay ? `${r.town.base}: ${r.stay.place}` : `${r.town.base}: choose a stay`) : r.stay?.place ?? r.booking?.what ?? (r.flights[0] ? `${r.flights[0].flightNumber} ${r.flights[0].from} to ${r.flights[0].to}` : ''))
const iconOf = (r: BookingRow) => KIND_ICON[r.stay?.kind || r.booking?.kind || { Stays: 'Stay', Flights: 'Flight', Car: 'Car', Dining: 'Dining', Activities: '', 'Visas and insurance': '' }[r.group]] ?? 'flag'

/** One slim line per thing, with the Plan's status circle. Tap it to open the details underneath. */
function Row({ row, sub, code, open, onToggle, children }: { row: BookingRow; sub: ReactNode; code?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <li data-row-ids={row.ids.join(' ')} className={`scroll-mt-20 ${ui.row}`}>
      <button data-open onClick={onToggle} aria-expanded={open} className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left">
        <StateCircle state={row.booked ? 'booked' : row.booking?.priority === 'Optional' ? 'optional' : 'todo'} icon={iconOf(row)} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-snug font-semibold">{titleOf(row)}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-muted">{sub}</span>
        </span>
        {code && <span className="max-w-28 shrink-0 truncate font-mono text-sm font-bold">{code}</span>}
        <span className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={18} /></span>
      </button>
      {open && <div className="px-2 pb-3">{children}</div>}
    </li>
  )
}

export function Bookings({ trip, who, now, booked, openId, actions, cachedFiles }: {
  trip: Trip
  who: string
  now: number
  /** Which half shows. */
  booked: boolean
  /** A row, or a group of them, that a link or search asked for. */
  openId: string
  actions: BookingActions
  cachedFiles?: ReadonlySet<string> | null
}) {
  const today = localDate(now, trip.timeZone)
  const saved = useSavedDocs(trip.documents, cachedFiles)
  const lines = useLiveQuery(() => db.lines.get(trip.id), [trip.id])?.lines ?? {}
  const all = bookingRows(trip)
  const done = all.filter((r) => r.booked).length
  // Marked booked by hand, a row stays where it is until you leave, so its code can be typed in.
  const [justBooked, setJustBooked] = useState<string[]>([])
  useEffect(() => setJustBooked([]), [booked])
  const rows = all.filter((r) => (booked ? r.booked : !r.booked || justBooked.includes(r.id)))
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  const allOpen = rows.length > 0 && rows.every((r) => open.has(r.id))

  // A night in the Plan, an alert or a search leads to one row: show its half, open it, light it up.
  useEffect(() => {
    const show = (id: string, light: boolean) => {
      const hit = all.find((r) => r.ids.includes(id))
      if (hit) {
        if (hit.booked !== booked) location.replace(`#Bookings/${hit.booked ? 'Booked' : 'ToBook'}/${id}`)
        setOpen((o) => new Set(o).add(hit.id))
        if (light) setTimeout(() => reveal(id), 50)
      } else if ((CATEGORIES as readonly string[]).includes(id)) {
        const group = groupOfChip(id as Category)
        if (!rows.some((r) => r.group === group) && all.some((r) => r.group === group)) location.replace(`#Bookings/${booked ? 'ToBook' : 'Booked'}/${id}`)
        setTimeout(() => document.querySelector(`[data-group="${group}"]`)?.scrollIntoView({ block: 'start' }), 100)
      }
    }
    if (openId) show(openId, true)
    const ask = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id !== openId) show(id, false) }
    addEventListener(REVEAL_EVENT, ask)
    if (lastReveal.id && lastReveal.id !== openId && Date.now() - lastReveal.at < 3000) show(lastReveal.id, false)
    return () => removeEventListener(REVEAL_EVENT, ask)
  }, [openId, booked, all.map((r) => `${r.id}${r.booked}`).join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const sub = (r: BookingRow) => {
    const nights = r.town ? nightsWord(r.town.nights) : ''
    const cost = r.booking?.costTotal ? <Amount trip={trip} amount={r.booking.costTotal} currency={r.booking.currency} /> : null
    if (r.booked) return <span>{[r.when ? dayLabel(r.when) : r.booking?.forWhen, nights].filter(Boolean).join(', ')}</span>
    const options = r.town?.options.length ?? 0
    const price = options > 1 ? null : cost
    return <>{r.booking && !r.town && <BookingTag tag={deadlineTag(r.booking, today, now)} />}<span>{r.town ? [dayLabel(r.when), nights, options > 1 && `${options} options`].filter(Boolean).join(', ') : r.booking?.forWhen}</span>{price}</>
  }
  const detail = (r: BookingRow) => {
    if (r.booked) return <Booked trip={trip} row={r} cachedFiles={saved} now={now} actions={actions} />
    if (r.town) {
      const { plan } = r.town
      const others = r.town.options.filter((s) => s.id !== plan?.id).sort((a, b) => b.votes.length - a.votes.length || (stayCost(a) || Infinity) - (stayCost(b) || Infinity))
      return (
        <div className="-mx-2 flex snap-x snap-mandatory scroll-px-4 items-stretch gap-3 overflow-x-auto px-4 pt-0.5 pb-2">
          {[...(plan ? [plan] : []), ...others].map((s) => <StayCard key={s.id} trip={trip} stay={s} who={who} lines={lines} actions={actions} isPlan={s === plan} />)}
        </div>
      )
    }
    if (r.booking) return <ToBook trip={trip} booking={r.booking} now={now} actions={actions} onMark={() => { setJustBooked((j) => [...j, r.id]); actions.onBooked(r.booking!) }} />
    return <Booked trip={trip} row={r} cachedFiles={saved} now={now} actions={actions} />
  }
  const groups = BOOKING_GROUPS.map((group) => ({ group, rows: rows.filter((r) => r.group === group) })).filter((g) => g.rows.length)
  const left = all.length - done
  return (
    <Page title="Bookings" parts={<Parts label="Bookings" parts={[{ label: 'To book', href: '#Bookings', on: !booked, count: left }, { label: 'Booked', href: '#Bookings/Booked', on: booked, count: done }]} />}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {booked ? <p className="px-1 text-sm font-semibold text-muted">{walletSubtitle(done, all.length, trip.documents, saved, VIEW)}</p>
            : <Progress done={done} total={all.length} label={left ? `${done} of ${all.length} booked` : 'All booked'} />}
        </div>
        {rows.length > 1 && <button onClick={() => setOpen(allOpen ? new Set() : new Set(rows.map((r) => r.id)))} aria-pressed={allOpen} className={`${ui.quiet} shrink-0`}>{allOpen ? 'Collapse all' : 'Expand all'}</button>}
      </div>
      {!booked && trip.bookings.some((b) => !b.booked) && (
        <button data-edit onClick={() => actions.onBookFlow()} className={`${ui.primary} min-h-12 justify-between md:justify-self-start`}>Book next, one at a time<Icon name="arrow" size={20} /></button>
      )}
      {!rows.length && <p className="py-6 text-center font-medium text-muted">{booked ? 'Nothing booked yet' : 'Everything is booked'}</p>}
      <div className={ui.columns}>
        {groups.map(({ group, rows: list }) => (
          <section key={group} aria-label={group} data-group={group} className="grid scroll-mt-16 gap-1.5">
            <h2 className={ui.label}>{group} <span className="font-medium tabular-nums">{list.length}</span></h2>
            <ul className={ui.card}>
              {list.map((r) => <Row key={r.id} row={r} sub={sub(r)} code={r.booked ? r.booking?.confirmation || r.flights[0]?.confirmation : ''} open={open.has(r.id)} onToggle={() => toggle(r.id)}>{detail(r)}</Row>)}
            </ul>
          </section>
        ))}
      </div>
      {booked && <div className="max-w-2xl"><DocList trip={trip} cachedFiles={saved} onOpen={actions.onDoc} onAdd={() => actions.onAddDoc()} /></div>}
    </Page>
  )
}
