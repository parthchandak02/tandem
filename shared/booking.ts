// Booking one thing at a time: what's next, who's on it, and everything needed to book it,
// for the app and for Claude alike.

import { ENUMS } from './format'
import { hasOfflineDoc, missingOfflineDocs } from './documents'
import { bookingFlights, flightSearch } from './links'
import { codesFor, type Code, type Person } from './people'
import { dayLabel, daysUntil } from './time'
import type { Booking, Item, Stay, Trip, TripDocument } from './trip'

export { hasOfflineDoc, missingOfflineDocs }

/** A claim lasts this long, so a booking someone walked away from frees itself. */
export const CLAIM_MS = 3 * 60 * 60_000

const rank = (p: string) => {
  const i = (ENUMS.priority as readonly string[]).indexOf(p)
  return i < 0 ? 99 : i
}

/** Still to book, most pressing first: earliest book-by date, then priority, then the biggest spend. */
export function bookingQueue(trip: Trip): Booking[] {
  return trip.bookings
    .filter((b) => !b.booked)
    .sort((a, b) => (a.bookBy || '9999').localeCompare(b.bookBy || '9999') || rank(a.priority) - rank(b.priority) || (b.costTotal ?? 0) - (a.costTotal ?? 0))
}

/** Who said they're booking this, if they said so recently. */
export function claimedBy(b: Booking, now: number): string | null {
  if (!b.startedBy || b.booked) return null
  const at = Date.parse(b.startedAt)
  return Number.isFinite(at) && now - at < CLAIM_MS ? b.startedBy : null
}

export interface BookingContext {
  booking: Booking
  items: Item[]
  stays: Stay[]
  documents: TripDocument[]
  codes: { person: string; code: Code }[]
  flightSearch: ReturnType<typeof flightSearch>
  /** Plain warnings worth reading before paying. */
  cautions: string[]
}

/** Something to finish first, like visas, makes refundable rates the safe choice. */
export function pendingFirst(trip: Trip): string[] {
  const open = [
    ...trip.checklist.filter((c) => !c.done).map((c) => c.task),
    ...trip.bookings.filter((b) => !b.booked).map((b) => b.what),
  ]
  return open.filter((t) => /\bvisas?\b/i.test(t))
}

export function bookingContext(trip: Trip, b: Booking, people: Person[], today: string): BookingContext {
  const items = trip.items.filter((i) => b.itemIds.includes(i.id) || i.bookingId === b.id)
  const stays = trip.stays.filter((s) => s.bookingId === b.id)
  const documents = trip.documents.filter((d) => d.linkedTo.includes(b.id))
  const cautions: string[] = []
  const first = pendingFirst(trip)
  if (first.length && !/visa/i.test(b.what)) cautions.push(`Not done yet: ${first[0]}. Choose a refundable rate until it is.`)
  if (b.bookBy) {
    const n = daysUntil(b.bookBy, today)
    if (n < 0) cautions.push(`Past its book-by date by ${-n} day${n === -1 ? '' : 's'}: check it's still available.`)
  }
  return { booking: b, items, stays, documents, codes: codesFor(people, b.what), flightSearch: flightSearch(trip, bookingFlights(trip, b.id)), cautions }
}

/** What to paste into Claude so it can book this with Claude in Chrome. */
export function claudePrompt(trip: Trip, b: Booking, who: string): string {
  return [
    `I'm ${who}. Help me book "${b.what}" for our trip in Tandem (trip ${trip.id}, booking ${b.id}).`,
    'Use the Tandem connector: call start_booking first, then use Claude in Chrome to open the booking link and fill it in with our dates, names and any discount code.',
    'Stop before paying and show me the total and the cancellation terms. Once I say it\'s booked, record it with log_booking and add the confirmation as a document.',
  ].join(' ')
}

export interface Tag {
  text: string
  tone: 'late' | 'soon' | 'later' | 'done'
}

/** A one-word deadline for a booking row: Late, Today, Tomorrow, a weekday this week, else a date. */
export function deadlineTag(b: Booking, today: string, now: number): Tag | null {
  if (b.booked) return { text: 'Booked', tone: 'done' }
  const by = claimedBy(b, now)
  if (by) return { text: `${by} booking`, tone: 'soon' }
  if (!b.bookBy) return null
  const n = daysUntil(b.bookBy, today)
  if (n < 0) return { text: 'Late', tone: 'late' }
  if (n === 0) return { text: 'Today', tone: 'late' }
  if (n === 1) return { text: 'Tomorrow', tone: 'soon' }
  const [weekday, day, month] = dayLabel(b.bookBy).split(' ')
  return n <= 6 ? { text: weekday, tone: 'soon' } : { text: `${day} ${month}`, tone: 'later' }
}

export const BOOKING_GROUPS = ['Visas and insurance', 'Flights', 'Stays', 'Car', 'Activities', 'Dining'] as const
export type BookingGroup = (typeof BOOKING_GROUPS)[number]

/** What kind of booking this is, from what it's linked to first, then from its name. */
export function bookingGroup(trip: Trip, b: Booking): BookingGroup {
  const text = `${b.what} ${b.forWhen}`
  if (/\b(visas?|insurance|declaration|nzeta|esta|passport)\b/i.test(text)) return 'Visas and insurance'
  if (bookingFlights(trip, b.id).length || /\bfl(y|ight)/i.test(b.what)) return 'Flights'
  if (trip.stays.some((s) => s.bookingId === b.id) || /^stay\b|\b(lodge|hotel|motel|hostel|villa|airbnb)\b/i.test(b.what)) return 'Stays'
  if (/\b(rental car|car rental|car hire|campervan|rental)\b/i.test(b.what)) return 'Car'
  const items = trip.items.filter((i) => b.itemIds.includes(i.id) || i.bookingId === b.id)
  if (items.some((i) => i.kind === 'Meal') || /\b(dinner|lunch|breakfast|restaurant|tasting menu)\b/i.test(b.what)) return 'Dining'
  return 'Activities'
}

/** The short name of each group, used for the category chips on To book and in page addresses. */
export const GROUP_CHIP = { 'Visas and insurance': 'Visas', Flights: 'Flights', Stays: 'Stays', Car: 'Car', Activities: 'Activities', Dining: 'Dining' } as const satisfies Record<BookingGroup, string>
export type Category = (typeof GROUP_CHIP)[BookingGroup]
export const CATEGORIES = BOOKING_GROUPS.map((g) => GROUP_CHIP[g])
export const groupOfChip = (c: Category) => BOOKING_GROUPS.find((g) => GROUP_CHIP[g] === c)!

/** Where a booking shows: a booking for a stay lives on that stay's card, the rest in their category. */
export function bookingTarget(trip: Trip, b: Booking): { hash: string; rowId: string } {
  const stay = trip.stays.find((s) => s.bookingId === b.id)
  if (stay) return { hash: 'Lists/Stays', rowId: stay.id }
  return { hash: `Lists/${GROUP_CHIP[bookingGroup(trip, b)]}`, rowId: b.id }
}

/** Bookings by group, each still to book first by deadline, then the booked ones. Empty groups are left out. */
export function groupedBookings(trip: Trip): { group: BookingGroup; bookings: Booking[]; booked: number }[] {
  const by = (a: Booking, b: Booking) => Number(a.booked) - Number(b.booked) || (a.bookBy || '9999').localeCompare(b.bookBy || '9999')
  return BOOKING_GROUPS.map((group) => {
    const bookings = trip.bookings.filter((b) => bookingGroup(trip, b) === group).sort(by)
    return { group, bookings, booked: bookings.filter((b) => b.booked).length }
  }).filter((g) => g.bookings.length)
}

export interface BookedForm {
  confirmation: string
  paid: string
  currency: string
  cancel: string
}

/** Builds Bookings row cell edits for the Mark booked form, clearing emptied fields to ''. */
export function bookedCells(who: string, form: BookedForm): Record<string, string> {
  const confirmation = form.confirmation.trim()
  const paid = form.paid.trim()
  const cancel = form.cancel.trim()
  const currency = form.currency.trim()
  const cells: Record<string, string> = {
    Booked: 'TRUE',
    'Booked by': who,
    'Started by': '',
    'Started at': '',
    Confirmation: confirmation,
    'Cost total': paid,
    'Cancel by': cancel,
  }
  if (paid && currency) cells.Currency = currency
  return cells
}


/** The Book by cell for a date picked on a phone: an ISO day, or '' to clear the deadline. */
export function bookByValue(input: string): string {
  const day = input.trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(`${day}T00:00:00Z`)) ? day : ''
}
