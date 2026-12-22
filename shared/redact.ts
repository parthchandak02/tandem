// The trip as people without the password see it, at /view. Every screen still works, but what
// could be misused or is private is blanked out or masked here, on the server, so it never reaches
// a viewer's phone: booking codes, seats, documents, money, and where exactly the travellers sleep.
import type { Row, TripDoc } from './doc'

/** What stands in for a hidden value, so viewers can see something is there. */
export const MASK = '••••••'
const SEAT_MASK = '••'
/** Places where the travellers sleep move to a point about this far from the real one. */
const ROUND = 50 // 1/50 of a degree: about 2 km.
/** Shorter secrets would match ordinary words. */
const MIN_SECRET = 4

const CURRENCIES = 'NZD|USD|INR|AUD|EUR|JPY|HKD|SGD|GBP|CAD|CHF|THB|MYR|IDR|AED|QAR|CNY|KRW|TWD|FJD|Rs\\.?'
const MONEY = new RegExp(`(?:(?:NZ|US|AU|CA|HK|S)?\\$|₹|€|£|¥|\\b(?:${CURRENCIES}))\\s?\\d[\\d,]*(?:\\.\\d+)?|\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:${CURRENCIES})\\b`, 'gi')
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g
const PHONE = /\+?\d[\d\s().-]{7,}\d/g
const SEATS = /\b(seats?)\b[^.\n]*/gi
// A date is digits and dashes too, so the phone pass would wipe "2027-04-10" out of a note.
const DATE_SHAPE = /\d{4}-\d{1,2}-\d{1,2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?|\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/g

/** Free text people or Claude wrote, where codes, prices, phone numbers and seats get copied. */
const TEXT = new Set(['Plan', 'Where', 'Notes', 'Plan B', 'What', 'For', 'Terms', 'Why', 'Tip', 'Reviews', 'Pros', 'Cons', 'Task', 'Wish', 'Where and why', 'Title', 'Description', 'Weather note', 'Lunch', 'Dinner'])

/** A code has a digit in it or is all capitals, so a word like "Booking" next to it is left alone. */
// A bare number under 5 digits is a year, a time or a count ("31 Jan 2027, 2 adults"), not a
// code: masking "2027" once blanked every date in the view-only copy (25 Nov 2026).
const looksLikeCode = (s: string) => s.length >= MIN_SECRET && !/^\d{1,4}$/.test(s) && (/\d/.test(s) || (/^[A-Z0-9-]+$/.test(s) && s.length >= 5))

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Removes the query string, where booking sites put codes and personal details. */
function bareLink(link: string): string {
  try {
    const url = new URL(link)
    return `${url.origin}${url.pathname}`
  } catch {
    return ''
  }
}

const masked = (value: string | undefined, mask = MASK) => (value?.trim() ? mask : '')
const round = (n: string) => (Number.isFinite(Number(n)) && n.trim() ? (Math.round(Number(n) * ROUND) / ROUND).toFixed(2) : n)
const inRange = (n: number, lo: number, hi: number) => n >= lo && n <= hi

/** True for a calendar date, not for a phone like 555-123-4567. */
function looksLikeDate(m: string): boolean {
  const iso = m.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$/)
  if (iso) return inRange(Number(iso[2]), 1, 12) && inRange(Number(iso[3]), 1, 31)
  const parts = m.match(/^(\d{1,4})[/-](\d{1,2})[/-](\d{1,4})$/)
  if (!parts) return false
  const [a, b, c] = [parts[1], parts[2], parts[3]].map(Number)
  if (parts[1].length === 4 && inRange(a, 1000, 9999) && inRange(b, 1, 12) && inRange(c, 1, 31)) return true
  return parts[3].length === 4 && inRange(c, 1000, 9999) && ((inRange(a, 1, 31) && inRange(b, 1, 12)) || (inRange(a, 1, 12) && inRange(b, 1, 31)))
}

/** Masks phone numbers, leaving dates that share the same characters. */
function hidePhones(text: string): string {
  const saved: string[] = []
  const shielded = text.replace(DATE_SHAPE, (m) => {
    if (!looksLikeDate(m)) return m
    saved.push(m)
    return `\uE000${saved.length - 1}\uE001`
  })
  return shielded.replace(PHONE, MASK).replace(/\uE000(\d+)\uE001/g, (_, i) => saved[Number(i)])
}

/**
 * A copy of the trip with private details taken out. extraSecrets are other strings to mask
 * wherever they appear, like the travellers' discount and membership codes.
 */
export function redactDoc(doc: TripDoc, extraSecrets: string[] = []): TripDoc {
  const t = doc.tabs
  // Every booking code is also masked wherever it was copied into notes or titles.
  const secrets = [
    ...t.Bookings.map((r) => r.Confirmation),
    ...t.Flights.map((r) => r.Confirmation),
    ...extraSecrets,
  ].flatMap((s) => (s ?? '').split(/[\s,/;:]+/)).filter(looksLikeCode)
  const secretPattern = secrets.length ? new RegExp([...new Set(secrets)].sort((a, b) => b.length - a.length).map(escape).join('|'), 'gi') : null
  const hideSecrets = (text: string) => (secretPattern ? text.replace(secretPattern, MASK) : text)
  const scrub = (text: string) => hidePhones(hideSecrets(text).replace(EMAIL, MASK).replace(SEATS, '$1 hidden').replace(MONEY, '$••'))
  // Codes are hidden in every column; the looser patterns only run on free text, so dates and IDs stay intact.
  const scrubRow = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v !== 'string' ? v : TEXT.has(k) ? scrub(v) : hideSecrets(v)]))

  const sleepPlaces = new Set(t.Stays.map((r) => r['Place ID']).filter(Boolean))
  const tabs = {
    ...t,
    Itinerary: t.Itinerary.map((r) => ({ ...r, 'Cost per person': '', 'Cost total': '', Link: bareLink(r.Link ?? ''), Review: '' })),
    // The booking's own link is where it is managed, so it stays private (Parth, 7 Dec 2026).
    Bookings: t.Bookings.map((r) => ({ ...r, Confirmation: masked(r.Confirmation), 'Cost total': '', Link: '' })),
    Stays: t.Stays.map((r) => ({ ...r, Address: '', 'Price per night': '', Total: '', Link: bareLink(r.Link ?? '') })),
    Flights: t.Flights.map((r) => ({ ...r, Confirmation: masked(r.Confirmation), Seat: masked(r.Seat, SEAT_MASK) })),
    // Money is hidden entirely.
    Expenses: [],
    // Documents are not shown at all: the view-only site is a showcase (Parth, 7 Dec 2026).
    Documents: [],
    Places: t.Places.map((r) => (sleepPlaces.has(r.ID) ? { ...r, Lat: round(r.Lat ?? ''), Lng: round(r.Lng ?? '') } : r)),
    // What goes in each suitcase and what each of them wears is theirs alone; guests see no Wear tab.
    Checklist: t.Checklist.filter((r) => r.Category !== 'Packing').map((r) => ({ ...r, Link: bareLink(r.Link ?? '') })),
    Outfits: [],
  }
  const settings = Object.fromEntries(Object.entries(doc.settings).filter(([k]) => !k.startsWith('planned ')).map(([k, v]) => [k, hideSecrets(v)]))
  return {
    ...doc,
    settings,
    tabs: Object.fromEntries(Object.entries(tabs).map(([name, rows]) => [name, rows.map(scrubRow)])) as TripDoc['tabs'],
  }
}
