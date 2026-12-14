// Book next: one booking at a time, with everything needed on one card. Saying "I'm booking this"
// shows on the other phone, so nothing gets booked twice. Claude can do the clicking.
import { useEffect, useRef, useState } from 'react'
import { bookedCells, bookingContext, bookingQueue, claimedBy, claudePrompt } from '../../shared/booking'
import { hasOfflineDoc, missingOfflineDocs } from '../../shared/documents'
import { dayLabel, daysUntil, localDate } from '../../shared/time'
import type { Booking, Trip, TripDocument } from '../../shared/trip'
import { usePeople } from '../lib/people'
import { Amount } from './Amount'
import { DocLinks } from './Documents'
import { FlightLinks } from './FlightLinks'
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import { Info } from './Info'
import { Choice } from './Choice'

export interface BookActions {
  onClaim: (b: Booking, on: boolean) => void
  onBooked: (b: Booking, cells: Record<string, string>) => void
  /** Puts a booked row back to not booked, for a slip of the finger or a cancelled booking. */
  onUnbook: (b: Booking) => void
  /** Sets the book-by date, or clears it with ''. */
  onBookBy: (b: Booking, date: string) => void
  /** Marks an unneeded booking deleted, with Undo. */
  onRemove: (b: Booking) => void
  onDoc: (d: TripDocument) => void
  onAddDoc: (bookingId: string) => void
}

const field = 'min-h-11 w-full rounded-xl border-2 border-line bg-card px-3 text-base font-medium text-ink'
const btn = 'press flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-bold'

function due(b: Booking, today: string) {
  if (!b.bookBy) return { text: 'No deadline', urgent: false }
  const n = daysUntil(b.bookBy, today)
  if (n < 0) return { text: `Book by ${dayLabel(b.bookBy)}, ${-n} day${n === -1 ? '' : 's'} ago`, urgent: true }
  if (n === 0) return { text: 'Book today', urgent: true }
  return { text: `Book by ${dayLabel(b.bookBy)}, in ${n} day${n === 1 ? '' : 's'}`, urgent: n <= 7 }
}

/** Saves booking details and either advances immediately or opens the offline-document prompt. */
export function submitMarkBooked(
  trip: Trip,
  booking: Booking,
  who: string,
  values: { confirmation: string; paid: string; currency: string; cancel: string },
  actions: { onBooked: BookActions['onBooked']; onDone: () => void; onPromptDoc: () => void },
) {
  actions.onBooked(booking, bookedCells(who, values))
  if (hasOfflineDoc(trip, booking.id)) actions.onDone()
  else actions.onPromptDoc()
}

/** Post-submit prompt offering an immediate shortcut to attach an offline confirmation document. */
export function BookedDocPrompt({
  booking,
  hasFile,
  onAddDoc,
  onDone,
}: {
  booking: Booking
  hasFile: boolean
  onAddDoc: BookActions['onAddDoc']
  onDone: () => void
}) {
  return (
    <div role="status" className="enter grid gap-2 rounded-card bg-card p-4">
      <p className="font-bold">Booked {booking.what}</p>
      {hasFile ? (
        <>
          <p className="text-sm text-muted">Offline confirmation file saved.</p>
          <button type="button" onClick={onDone} className={`${btn} bg-teal text-on-teal`}><Icon name="check" size={18} />Done</button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">No offline confirmation file yet. Upload a PDF or photo so it opens with no signal.</p>
          <button type="button" onClick={() => onAddDoc(booking.id)} className={`${btn} bg-teal text-on-teal`}><Icon name="upload" size={18} />Add confirmation document</button>
          <button type="button" onClick={onDone} className={`${btn} border-2 border-line text-sm`}>Not now</button>
        </>
      )}
    </div>
  )
}

/** Form for recording or updating a booking's confirmation, paid total and free-cancel date. */
export function MarkBookedForm({
  trip,
  booking,
  who,
  onBooked,
  onDone,
  onAddDoc,
}: {
  trip: Trip
  booking: Booking
  who: string
  onBooked: BookActions['onBooked']
  onDone: () => void
  onAddDoc: BookActions['onAddDoc']
}) {
  const hasFile = hasOfflineDoc(trip, booking.id)
  const [needsDoc, setNeedsDoc] = useState(false)
  const doneRef = useRef(false)
  useEffect(() => {
    if (needsDoc && hasFile && !doneRef.current) {
      doneRef.current = true
      onDone()
    }
  }, [needsDoc, hasFile, onDone])

  if (needsDoc) {
    return <BookedDocPrompt booking={booking} hasFile={hasFile} onAddDoc={onAddDoc} onDone={onDone} />
  }

  return (
    <form
      aria-label="Mark booked"
      className="enter grid gap-2 rounded-card bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault()
        const d = new FormData(e.currentTarget)
        submitMarkBooked(
          trip,
          booking,
          who,
          {
            confirmation: String(d.get('confirmation') ?? ''),
            paid: String(d.get('paid') ?? ''),
            currency: String(d.get('currency') ?? ''),
            cancel: String(d.get('cancel') ?? ''),
          },
          { onBooked, onDone, onPromptDoc: () => setNeedsDoc(true) },
        )
      }}
    >
      <input name="confirmation" aria-label="Confirmation number" placeholder="Confirmation number" defaultValue={booking.confirmation} autoComplete="off" autoFocus className={`${field} font-mono`} />
      <div className="flex gap-2">
        <input name="paid" type="number" inputMode="decimal" step="0.01" min="0" aria-label="Total paid" placeholder="Total paid" defaultValue={booking.costTotal ?? ''} className={`${field} min-w-0 flex-1`} />
        <div className="w-40 shrink-0"><Choice label="Currency" hideLabel name="currency" defaultValue={booking.currency || trip.localCurrency} options={[...new Set([trip.homeCurrency, trip.localCurrency, booking.currency].filter(Boolean))].map((c) => ({ value: c, label: c }))} /></div>
      </div>
      <label className="text-sm text-muted">Free to cancel until
        <input name="cancel" type="date" defaultValue={booking.cancelBy} className={`mt-1 ${field}`} />
      </label>
      <button className={`${btn} bg-teal text-on-teal`}><Icon name="check" size={18} />Mark booked</button>
      {!hasFile && <p className="text-center text-[13px] font-semibold text-hot">No offline confirmation file yet</p>}
      <button type="button" onClick={() => onAddDoc(booking.id)} className="press min-h-11 text-sm font-bold text-teal">Add the confirmation as a document</button>
    </form>
  )
}

/** The due line, and a tap on it to set, change or clear the book-by date. */
export function DueLine({ booking, today, onBookBy }: { booking: Booking; today: string; onBookBy: BookActions['onBookBy'] }) {
  const [open, setOpen] = useState(false)
  const when = due(booking, today)
  const tone = when.urgent ? 'text-hot' : 'text-muted'
  if (booking.booked) return <p className={`text-sm font-bold ${tone}`}>{when.text}</p>
  const save = (date: string) => {
    onBookBy(booking, date)
    setOpen(false)
  }
  return (
    <>
      <button data-edit onClick={() => setOpen(!open)} aria-expanded={open} className={`press -mx-1 flex min-h-11 items-center gap-1.5 px-1 text-sm font-bold ${tone}`}>
        {when.text}
        {booking.bookBy ? <Icon name="plan" size={15} /> : <span className="rounded-full border-2 border-teal px-2 py-0.5 text-teal">Set date</span>}
      </button>
      {open && (
        <form aria-label="Set book-by date" className="enter mt-1 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); save(String(new FormData(e.currentTarget).get('bookBy') ?? '')) }}>
          <input name="bookBy" type="date" aria-label="Book by" defaultValue={booking.bookBy} autoFocus className={`${field} min-w-0 flex-1`} />
          <button className={`${btn} min-h-11 bg-teal text-sm text-on-teal`}>Save</button>
          {booking.bookBy && <button type="button" onClick={() => save('')} className={`${btn} min-h-11 border-2 border-line text-sm`}>Clear</button>}
        </form>
      )}
    </>
  )
}

/** The details for one booking, and the two ways to book it: yourself, or with Claude. */
function Card({ trip, booking, who, now, actions, onDone }: { trip: Trip; booking: Booking; who: string; now: number; actions: BookActions; onDone: () => void }) {
  const [people] = usePeople()
  const today = localDate(now, trip.timeZone)
  const ctx = bookingContext(trip, booking, people, today)
  const other = claimedBy(booking, now)
  const mine = other === who
  const [copied, setCopied] = useState('')
  const [claude, setClaude] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [saving, setSaving] = useState(false)
  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text)
    setCopied(what)
  }
  const details = booking.terms || ctx.items.length > 0 || ctx.stays.length > 0
  return (
    <article aria-label={booking.what} className="grid gap-2.5">
      <div className="ticket rounded-card bg-card px-4 py-3">
        <DueLine booking={booking} today={today} onBookBy={actions.onBookBy} />
        <h3 className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight">{booking.what}</h3>
        <p className="mt-1 font-medium text-muted">{[booking.forWhen, booking.costTotal ? null : 'No price yet'].filter(Boolean).join(', ')}{booking.costTotal ? <>{booking.forWhen ? ', about ' : 'About '}<Amount trip={trip} amount={booking.costTotal} currency={booking.currency} /></> : null}</p>
        {other && !mine && <p className="mt-2 rounded-xl bg-sun/25 px-3 py-2 text-sm font-bold">{other} is booking this now</p>}
        {mine && <p className="mt-2 rounded-xl bg-teal/15 px-3 py-2 text-sm font-bold text-teal">You're booking this</p>}
      </div>

      {ctx.cautions.map((c) => <p key={c} className="rounded-card border-2 border-sun bg-card px-4 py-3 text-sm leading-snug font-semibold">{c}</p>)}

      {/* One obvious next step. Everything else is a tap away. */}
      {booking.link && <a href={booking.link} target="_blank" rel="noreferrer" onClick={() => !other && actions.onClaim(booking, true)} className={`${btn} bg-hot text-white`}><Icon name="link" size={18} />Open the booking site</a>}
      {ctx.flightSearch && <FlightLinks search={ctx.flightSearch} />}

      {ctx.codes.map(({ person, code }) => (
        <button key={code.id} onClick={() => copy(code.code, code.id)} className="press flex items-center gap-3 rounded-card bg-card px-4 py-2.5 text-left">
          <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold text-muted">{code.label}{people.length > 1 ? `, ${person}'s` : ''}</span><span className="block font-mono text-lg font-bold">{code.code}</span></span>
          <span className="text-sm font-bold text-teal">{copied === code.id ? 'Copied' : 'Copy'}</span>
        </button>
      ))}

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => actions.onClaim(booking, !mine)} className={`${btn} border-2 border-line text-sm`}>{mine ? "I've stopped" : "I'm booking this"}</button>
        <button onClick={() => setClaude(!claude)} aria-expanded={claude} className={`${btn} border-2 border-line text-sm`}><Icon name="spark" size={16} />Book with Claude</button>
      </div>
      {claude && (
        <div className="rounded-card bg-card p-4 text-sm leading-snug">
          <p className="flex items-center justify-between font-bold">Paste this into Claude<Info label="How booking with Claude works">Claude needs the Tandem connector, and Claude in Chrome to click through the site. It fills in the booking, stops before payment so you can check the total and terms, then records it here.</Info></p>
          <button onClick={() => copy(claudePrompt(trip, booking, who), 'prompt')} className={`${btn} mt-2 w-full bg-teal text-sm text-on-teal`}><Icon name="copy" size={16} />{copied === 'prompt' ? 'Copied. Paste it into Claude' : 'Copy the message for Claude'}</button>
          <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="press mt-1 flex min-h-11 items-center justify-center text-sm font-bold text-teal">Open Claude</a>
        </div>
      )}

      {details && (
        <>
          <button onClick={() => setShowDetails(!showDetails)} aria-expanded={showDetails} className="press flex min-h-11 items-center gap-1 justify-self-start px-1 text-sm font-bold text-teal">{showDetails ? 'Hide details' : 'Dates, plans and terms'}</button>
          {showDetails && (
            <div className="enter grid gap-1 rounded-card bg-card px-4 py-3 text-[15px] leading-snug">
              {ctx.stays.map((s) => <p key={s.id}><span className="font-bold">{s.place}</span>, {dayLabel(s.checkIn)} to {dayLabel(s.checkOut)}{s.address ? `, ${s.address}` : ''}</p>)}
              {ctx.items.map((i) => <p key={i.id}><span className="font-bold">Day {i.day}</span>, {dayLabel(i.date)}: {i.plan}</p>)}
              {booking.terms && <p className="text-muted">{booking.terms}</p>}
            </div>
          )}
        </>
      )}

      {ctx.documents.length > 0 && <DocLinks docs={ctx.documents} onOpen={actions.onDoc} />}

      {booking.booked && !saving ? (
        <div className="grid gap-2">
          {!hasOfflineDoc(trip, booking.id) && (
            <p className="rounded-card border-2 border-sun bg-card px-4 py-2.5 text-sm font-semibold">No offline confirmation file yet. Upload a PDF or photo so it opens with no signal.</p>
          )}
          <button type="button" onClick={() => actions.onAddDoc(booking.id)} className={`${btn} border-2 border-teal text-sm text-teal`}><Icon name="upload" size={16} />Add the confirmation as a document</button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setSaving(true)} className={`${btn} border-2 border-line text-sm`}>Edit details</button>
            <button onClick={() => actions.onUnbook(booking)} className={`${btn} border-2 border-line text-sm`}><Icon name="undo" size={16} />Undo booking</button>
          </div>
        </div>
      ) : !saving ? (
        <div className="grid gap-1">
          <button onClick={() => setSaving(true)} className={`${btn} border-2 border-teal text-teal`}><Icon name="check" size={18} />I booked it</button>
          <button type="button" data-edit onClick={() => actions.onRemove(booking)} className="press min-h-11 w-full text-sm font-semibold text-muted">Not needed, remove</button>
        </div>
      ) : (
        <MarkBookedForm trip={trip} booking={booking} who={who} onBooked={actions.onBooked} onDone={onDone} onAddDoc={actions.onAddDoc} />
      )}
    </article>
  )
}

/** Walks through what's left to book, most pressing first. Skipping only moves on, on this phone. */
export function BookFlow({ trip, who, now, startId, actions, onClose }: { trip: Trip; who: string; now: number; startId?: string; actions: BookActions; onClose: () => void }) {
  const queue = bookingQueue(trip)
  const [skipped, setSkipped] = useState<string[]>([])
  // Pinned, so changing the book-by date re-sorts the queue without jumping to another card.
  const [currentId, setCurrentId] = useState<string | null>(startId ?? queue[0]?.id ?? null)
  const [stamp, setStamp] = useState<{ id: string; what: string } | null>(null)
  const rest = queue.filter((b) => !skipped.includes(b.id))
  const current = trip.bookings.find((b) => b.id === currentId) ?? rest[0] ?? queue[0]
  const booked = trip.bookings.length - queue.length
  const missingDocs = missingOfflineDocs(trip)
  const next = () => {
    if (current) {
      const nextSkipped = [...skipped.filter((id) => id !== current.id), current.id]
      setSkipped(nextSkipped)
      const after = queue.filter((b) => !nextSkipped.includes(b.id))
      setCurrentId((after[0] ?? queue.find((b) => b.id !== current.id) ?? queue[0])?.id ?? null)
    }
  }
  return (
    <Sheet
      title="Book next"
      onClose={onClose}
      footer={current && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted">{booked} of {trip.bookings.length} booked, {queue.length} to go</p>
          {queue.length > 1 && <button onClick={next} className="press flex min-h-11 items-center gap-1 text-sm font-bold text-teal">Skip for now<Icon name="arrow" size={16} /></button>}
        </div>
      )}
    >
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-gradient-to-r from-teal to-sun transition-[width] duration-500" style={{ width: `${trip.bookings.length ? Math.max((booked / trip.bookings.length) * 100, 2) : 0}%` }} />
      </div>
      {stamp && (
        <div role="status" className="enter mb-3 grid gap-2 rounded-card bg-teal px-4 py-3 text-on-teal">
          <p className="font-bold">Booked {stamp.what}. {trip.travellers.filter((n) => n !== who).join(' and ')} will see it.</p>
          {!hasOfflineDoc(trip, stamp.id) && (
            <button type="button" onClick={() => actions.onAddDoc(stamp.id)} className="press flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-card px-3 text-sm font-bold text-teal">
              <Icon name="upload" size={16} />Add the confirmation as a document
            </button>
          )}
        </div>
      )}
      {current ? (
        <Card
          key={current.id}
          trip={trip}
          booking={current}
          who={who}
          now={now}
          actions={actions}
          onDone={() => {
            setStamp({ id: current.id, what: current.what })
            const nextCard = rest.find((b) => b.id !== current.id) ?? queue.find((b) => b.id !== current.id)
            setCurrentId(nextCard?.id ?? null)
          }}
        />
      ) : (
        <div className="rounded-card bg-card p-5 text-center">
          <p className="text-2xl font-extrabold">Everything's booked</p>
          <p className="mt-1 text-muted">Free cancellation dates and the trip itself will show up in Alerts.</p>
          {missingDocs.length > 0 && (
            <div className="mt-4 grid gap-2 border-t-2 border-dashed border-line pt-3 text-left">
              <p className="text-sm font-bold text-hot">{missingDocs.length} booked without an offline confirmation file</p>
              {missingDocs.map((b) => (
                <button key={b.id} type="button" onClick={() => actions.onAddDoc(b.id)} className="press flex min-h-11 items-center justify-between gap-2 rounded-xl bg-paper px-3 text-sm font-bold text-teal">
                  <span className="truncate text-ink">{b.what}</span>
                  <span className="shrink-0">Add file</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}
