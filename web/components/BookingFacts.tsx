// A booking's facts, from its fields, not from a paragraph of notes (Parth, 26 Nov 2026): the code
// with a copy button, where it was booked, the price, the free-cancel date, what's included, and
// buttons to open the confirmation email and to manage the booking.
import { useState } from 'react'
import { bookingLinks } from '../../shared/documents'
import { dayLabel, localDate } from '../../shared/time'
import type { Booking, Trip } from '../../shared/trip'
import { Amount } from './Amount'
import { Icon } from './Icon'
import { VIEW } from '../lib/view'

const btn = 'press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-line px-3 text-sm font-bold whitespace-nowrap'

export function BookingFacts({ trip, booking, now }: { trip: Trip; booking: Booking; now: number }) {
  const [copied, setCopied] = useState(false)
  const { email, manage } = bookingLinks(trip, booking.id)
  const today = localDate(now, trip.timeZone)
  const days = booking.cancelBy ? Math.round((Date.parse(booking.cancelBy) - Date.parse(today)) / 86_400_000) : null
  const copy = () => {
    void navigator.clipboard?.writeText(booking.confirmation).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  return (
    <section aria-label="Booking" className="mt-3 grid gap-2 rounded-2xl border-2 border-line p-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
        <span className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold ${booking.booked ? 'bg-ok text-on-ok' : 'border-2 border-hot text-hot'}`}>{booking.booked ? <><Icon name="check" size={13} />Booked</> : 'Not booked yet'}</span>
        {booking.confirmation && !VIEW && (
          <button onClick={copy} aria-label={`Copy confirmation ${booking.confirmation}`} className="press -my-2 inline-flex min-h-11 items-center gap-1.5 font-mono font-bold">
            {booking.confirmation}<Icon name={copied ? 'check' : 'copy'} size={15} />
          </button>
        )}
        {booking.bookedVia && <span className="font-medium text-muted">via {booking.bookedVia}</span>}
      </p>
      {(booking.costTotal || booking.cancelBy) && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
          {booking.costTotal ? <span><Amount trip={trip} amount={booking.costTotal} currency={booking.currency} className="font-bold" /> for both</span> : null}
          {booking.cancelBy && (
            <span className={`font-semibold ${days !== null && days <= 1 ? 'text-hot' : 'text-muted'}`}>
              {days !== null && days < 0 ? 'No free cancel since ' : 'Free cancel until '}{dayLabel(booking.cancelBy)}
            </span>
          )}
        </p>
      )}
      {booking.includes && <p className="text-[15px]"><span className="font-semibold text-muted">Includes </span>{booking.includes}</p>}
      {booking.terms && <p className="text-sm text-muted">{booking.terms}</p>}
      {(email || manage) && !VIEW && (
        <div className="flex flex-wrap gap-2">
          {email && <a href={email} target="_blank" rel="noreferrer" className={btn}><Icon name="mail" size={17} />Open email</a>}
          {manage && <a href={manage} target="_blank" rel="noreferrer" className={btn}><Icon name="link" size={17} />Manage</a>}
        </div>
      )}
    </section>
  )
}
