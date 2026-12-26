// Everything to show at a counter: flights, stays and bookings, in the order they happen.

import { BOOKING_GROUPS, bookingGroup, type BookingGroup } from './booking'
import { stayChoices, type StayChoice } from './decide'
import { docOfflineStatus } from './documents'
import { clock, dayLabel } from './time'
import type { Booking, Flight, Stay, Trip, TripDocument } from './trip'
import type { CellEdit } from './decide'

/** A flight time is local to its airport, so it can carry the airport code to say so. */
export const flightTime = (at: string, airport?: string) => {
  const [date, time] = at.split(/[ T]/)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return at
  return [dayLabel(date), time && `${clock(time.slice(0, 5))}${airport ? ` ${airport.trim().toUpperCase()} time` : ''}`].filter(Boolean).join(', ')
}

/** One thing to book or already booked. Everything that counts bookings counts these, so the same
 * number shows wherever it appears. A flight ticket with several legs is one row, and so is a town. */
export interface BookingRow {
  id: string
  group: BookingGroup
  booked: boolean
  /** ISO date it happens, when known. */
  when: string
  booking?: Booking
  /** A town still choosing between stays, or the one stay it settled on. */
  town?: StayChoice
  stay?: Stay
  flights: Flight[]
  /** Every row ID this stands for, so search and links find it. */
  ids: string[]
}

export function bookingRows(trip: Trip): BookingRow[] {
  const byId = (id: string) => trip.bookings.find((b) => b.id === id)
  const used = new Set<string>()
  const out: BookingRow[] = []
  const stayRow = (stay: Stay | undefined, town: StayChoice | undefined, id: string, options: Stay[]) => {
    const booking = stay && byId(stay.bookingId)
    if (booking) used.add(booking.id)
    out.push({ id, group: 'Stays', booked: !!booking?.booked, when: (stay ?? options[0])?.checkIn ?? '', booking, town, stay, flights: [], ids: options.flatMap((s) => [s.id, s.bookingId]).filter(Boolean) })
  }
  for (const town of stayChoices(trip)) {
    // A town you sleep in twice has two picks, and a backup can be booked too; each is its own row.
    const own = town.options.filter((s) => s.id !== town.plan?.id && (s.pick === 'Pick' || byId(s.bookingId)?.booked))
    stayRow(town.plan ?? undefined, town, `town:${town.base}`, town.options.filter((s) => !own.includes(s)))
    for (const s of own) stayRow(s, undefined, s.id, [s])
  }
  // What's left on an unpicked stay is only an option in its town.
  for (const s of trip.stays) used.add(s.bookingId)
  const dated = (b: Booking) => trip.items.filter((i) => b.itemIds.includes(i.id) || i.bookingId === b.id).map((i) => i.date).sort()[0] ?? ''
  for (const b of trip.bookings.filter((x) => !used.has(x.id))) {
    const flights = trip.flights.filter((f) => f.bookingId === b.id)
    out.push({ id: b.id, group: bookingGroup(trip, b), // Codes on every leg mean the ticket is bought, even if nobody ticked it off.
      booked: b.booked || (flights.length > 0 && flights.every((f) => f.confirmation)), when: flights[0]?.depart.slice(0, 10) || dated(b), booking: b, flights, ids: [b.id, ...flights.map((f) => f.id)] })
  }
  for (const f of trip.flights.filter((x) => !byId(x.bookingId))) {
    out.push({ id: f.id, group: 'Flights', booked: !!f.confirmation, when: f.depart.slice(0, 10), flights: [f], ids: [f.id] })
  }
  return out.sort((a, b) => BOOKING_GROUPS.indexOf(a.group) - BOOKING_GROUPS.indexOf(b.group) || (a.when || '9999').localeCompare(b.when || '9999'))
}

/** The cells a confirmation code changes: a booking becomes booked by `who`
 * and its claim clears; a flight with no booking row just keeps the code. */
export function confirmEdits(pass: { bookingId: string; flightId: string }, code: string, who: string): CellEdit[] {
  if (pass.bookingId) {
    const cell = (column: string, value: string): CellEdit => ({ tab: 'Bookings', rowId: pass.bookingId, column, value })
    return [cell('Confirmation', code), cell('Booked', 'TRUE'), cell('Booked by', who), cell('Started by', ''), cell('Started at', '')]
  }
  return pass.flightId ? [{ tab: 'Flights', rowId: pass.flightId, column: 'Confirmation', value: code }] : []
}

/** The line over what's booked: how much is booked and whether every document works with no signal. */
export function walletSubtitle(
  booked: number,
  total: number,
  docs: Pick<TripDocument, 'file' | 'link'>[],
  cachedFiles: ReadonlySet<string> | null,
  view = false,
): string {
  const base = `${booked} of ${total} booked`
  if (view) return base
  let checking = false
  let uncached = 0
  let linkOnly = 0
  for (const d of docs) {
    const s = docOfflineStatus(d, cachedFiles)
    if (s === 'checking') checking = true
    else if (s === 'uncached') uncached++
    else if (s === 'link-only') linkOnly++
  }
  if (checking) return base
  const notes = [
    uncached > 0 ? `${uncached} ${uncached === 1 ? 'file' : 'files'} not saved` : '',
    linkOnly > 0 ? `${linkOnly} ${linkOnly === 1 ? 'link needs' : 'links need'} signal` : '',
  ].filter(Boolean)
  return notes.length ? `${base}, ${notes.join(', ')}` : `${base}, all saved for no signal`
}
