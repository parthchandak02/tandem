// Everything to show at a counter: flights, stays and bookings, in the order they happen.

import { nights } from './budget'
import { docOfflineStatus } from './documents'
import { clock, dayLabel } from './time'
import type { Trip, TripDocument } from './trip'
import type { CellEdit } from './decide'

export interface Pass {
  id: string
  kind: 'Flight' | 'Stay' | 'Booking'
  title: string
  detail: string
  /** ISO date when known, for ordering. */
  when: string
  whenLabel: string
  booked: boolean
  confirmation: string
  bookingId: string
  link: string
  /** Where the confirmation is stored, when there is no booking row. */
  flightId: string
}

/** A flight time is local to its airport, so it can carry the airport code to say so. */
export const flightTime = (at: string, airport?: string) => {
  const [date, time] = at.split(/[ T]/)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return at
  return [dayLabel(date), time && `${clock(time.slice(0, 5))}${airport ? ` ${airport.trim().toUpperCase()} time` : ''}`].filter(Boolean).join(', ')
}

export function passes(trip: Trip): Pass[] {
  const booking = (id: string) => trip.bookings.find((b) => b.id === id)
  const used = new Set<string>()
  const out: Pass[] = []
  for (const f of trip.flights) {
    const b = booking(f.bookingId)
    if (b) used.add(b.id)
    out.push({
      id: f.id, kind: 'Flight', title: `${f.flightNumber} ${f.from} to ${f.to}`.trim(),
      detail: [f.airline, f.seat && `Seat ${f.seat}`].filter(Boolean).join(', '),
      when: f.depart.slice(0, 10), whenLabel: flightTime(f.depart, f.from), booked: !!b?.booked || !!f.confirmation,
      confirmation: f.confirmation || b?.confirmation || '', bookingId: f.bookingId, link: b?.link ?? '', flightId: f.id,
    })
  }
  for (const s of trip.stays.filter((x) => x.pick === 'Pick')) {
    const b = booking(s.bookingId)
    if (b) used.add(b.id)
    const n = nights(s)
    const nightsLabel = n > 0 ? `${n} night${n === 1 ? '' : 's'}` : ''
    out.push({
      id: s.id, kind: 'Stay', title: s.place, detail: s.address || s.base,
      when: s.checkIn, whenLabel: [s.checkIn ? dayLabel(s.checkIn) : '', nightsLabel].filter(Boolean).join(', '), booked: !!b?.booked,
      confirmation: b?.confirmation ?? '', bookingId: s.bookingId, link: s.link || (b?.link ?? ''), flightId: '',
    })
  }
  const dated = (ids: string[]) => trip.items.filter((i) => ids.includes(i.id)).map((i) => i.date).sort()[0] ?? ''
  for (const b of trip.bookings.filter((x) => !used.has(x.id))) {
    const when = dated(b.itemIds) || trip.items.find((i) => i.bookingId === b.id)?.date || ''
    out.push({
      id: b.id, kind: 'Booking', title: b.what, detail: b.forWhen, when, whenLabel: when ? dayLabel(when) : b.forWhen,
      booked: b.booked, confirmation: b.confirmation, bookingId: b.id, link: b.link, flightId: '',
    })
  }
  return out.sort((a, b) => Number(b.booked) - Number(a.booked) || (a.when || '9999').localeCompare(b.when || '9999'))
}

/** The cells a confirmation code from the Wallet changes: a booking becomes booked by `who`
 * and its claim clears; a flight with no booking row just keeps the code. */
export function confirmEdits(pass: Pick<Pass, 'bookingId' | 'flightId'>, code: string, who: string): CellEdit[] {
  if (pass.bookingId) {
    const cell = (column: string, value: string): CellEdit => ({ tab: 'Bookings', rowId: pass.bookingId, column, value })
    return [cell('Confirmation', code), cell('Booked', 'TRUE'), cell('Booked by', who), cell('Started by', ''), cell('Started at', '')]
  }
  return pass.flightId ? [{ tab: 'Flights', rowId: pass.flightId, column: 'Confirmation', value: code }] : []
}

/** Wallet header line: booked passes and whether every document works with no signal. */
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
