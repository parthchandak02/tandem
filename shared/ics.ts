// The booked parts of a trip as an iCalendar file, for the phone's own calendar.
// Only title, time and place go in: no confirmation numbers, costs, notes or links.

import { DEFAULT_MINUTES } from './format'
import { itemEnd, itemStart, itemZone, isOptional, zonedInstant } from './time'
import type { Item, Trip } from './trip'

/** RFC 5545 text: backslash, semicolon, comma and newlines are escaped. */
export const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const day = (iso: string) => iso.replace(/-/g, '')
const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/** Lines over 75 octets carry on after a newline and a space. */
function fold(line: string): string {
  const out: string[] = []
  let rest = line
  while (rest.length > 60) {
    out.push(rest.slice(0, 60))
    rest = rest.slice(60)
  }
  return [...out, rest].join('\r\n ')
}

interface Event { uid: string; title: string; where: string; start: number | string; end: number | string }

const flat = (n: string) => n.toUpperCase().replace(/\s/g, '')

/** Booked: its own status says so, or the booking it belongs to is booked. */
function booked(trip: Trip, item: Item): boolean {
  const b = trip.bookings.find((x) => x.id === item.bookingId || x.itemIds.includes(item.id))
  return item.status === 'Booked' || !!b?.booked
}

export function tripEvents(trip: Trip): Event[] {
  const out: Event[] = []
  const placeName = (id: string) => trip.places.find((p) => p.id === id)?.name ?? ''
  for (const f of trip.flights) {
    const [date, time] = f.depart.split(/[ T]/)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !/^\d{1,2}:\d{2}/.test(time ?? '')) continue
    // The timeline item for the leg knows the departure zone; without one, the trip zone.
    const item = f.flightNumber ? trip.items.find((i) => i.kind === 'Flight' && flat(i.plan).includes(flat(f.flightNumber))) : undefined
    const [h, m] = time.split(':').map(Number)
    const start = zonedInstant(date, h * 60 + m, item ? itemZone(trip, item) : trip.timeZone)
    // The arrival airport's zone isn't known, so the length comes from the plan, as on the timeline.
    const end = item ? itemEnd(trip, { ...item, date, start: time.slice(0, 5) }) : null
    out.push({ uid: f.id, title: `${f.flightNumber} ${f.from} to ${f.to}`.trim(), where: f.from, start, end: end ?? start + DEFAULT_MINUTES.Flight * 60_000 })
  }
  for (const s of trip.stays.filter((x) => x.pick === 'Pick')) {
    const where = s.address || s.place
    if (s.checkIn) out.push({ uid: `${s.id}-in`, title: `Check in: ${s.place}`, where, start: s.checkIn, end: nextDay(s.checkIn) })
    if (s.checkOut) out.push({ uid: `${s.id}-out`, title: `Check out: ${s.place}`, where, start: s.checkOut, end: nextDay(s.checkOut) })
  }
  for (const i of trip.items) {
    if (i.kind === 'Flight' || !i.start || i.status === 'Skip' || isOptional(i) || !booked(trip, i)) continue
    const start = itemStart(trip, i)
    const end = itemEnd(trip, i)
    if (start === null || end === null) continue
    out.push({ uid: i.id, title: i.plan, where: i.where || placeName(i.placeId), start, end })
  }
  return out
}

/** The whole file. `at` stamps each event; the UIDs stay the same so a re-import updates. */
export function tripIcs(trip: Trip, at: number): string {
  const when = (key: string, v: number | string) => (typeof v === 'number' ? `${key}:${utc(v)}` : `${key};VALUE=DATE:${day(v)}`)
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tandem//Trip//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(trip.name)}`]
  for (const e of tripEvents(trip)) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}.${trip.id}@tandem`, `DTSTAMP:${utc(at)}`, when('DTSTART', e.start), when('DTEND', e.end), `SUMMARY:${icsText(e.title)}`)
    if (e.where) lines.push(`LOCATION:${icsText(e.where)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
