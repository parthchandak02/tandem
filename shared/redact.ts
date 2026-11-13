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

const MONEY = /(?:(?:NZ|US|AU|CA|HK|S)?\$|₹|€|£|¥|NZD|USD|INR|AUD|EUR|JPY)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:NZD|USD|INR|AUD|EUR|JPY))?/gi
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g
const PHONE = /\+?\d[\d\s().-]{7,}\d/g
const SEATS = /\b(seats?)\b[^.\n]*/gi

/** Free text people or Claude wrote, where codes, prices, phone numbers and seats get copied. */
const TEXT = new Set(['Plan', 'Where', 'Notes', 'Plan B', 'What', 'For', 'Terms', 'Why', 'Tip', 'Reviews', 'Pros', 'Cons', 'Task', 'Wish', 'Where and why', 'Title', 'Description', 'Weather'])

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
  ].flatMap((s) => (s ?? '').split(/[\s,/]+/)).filter((s) => s.length >= MIN_SECRET)
  const secretPattern = secrets.length ? new RegExp([...new Set(secrets)].sort((a, b) => b.length - a.length).map(escape).join('|'), 'gi') : null
  const hideSecrets = (text: string) => (secretPattern ? text.replace(secretPattern, MASK) : text)
  const scrub = (text: string) => hideSecrets(text).replace(EMAIL, MASK).replace(SEATS, '$1 hidden').replace(MONEY, '$••').replace(PHONE, MASK)
  // Codes are hidden in every column; the looser patterns only run on free text, so dates and IDs stay intact.
  const scrubRow = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v !== 'string' ? v : TEXT.has(k) ? scrub(v) : hideSecrets(v)]))

  const sleepPlaces = new Set(t.Stays.map((r) => r['Place ID']).filter(Boolean))
  const tabs = {
    ...t,
    Itinerary: t.Itinerary.map((r) => ({ ...r, 'Cost per person': '', 'Cost total': '', Link: bareLink(r.Link ?? '') })),
    Bookings: t.Bookings.map((r) => ({ ...r, Confirmation: masked(r.Confirmation), 'Cost total': '', Link: bareLink(r.Link ?? '') })),
    Stays: t.Stays.map((r) => ({ ...r, Address: '', 'Price per night': '', Total: '', Link: bareLink(r.Link ?? '') })),
    Flights: t.Flights.map((r) => ({ ...r, Confirmation: masked(r.Confirmation), Seat: masked(r.Seat, SEAT_MASK) })),
    // Money is hidden entirely.
    Expenses: [],
    // Documents stay listed, so people can see they exist, but nothing in them is reachable.
    Documents: t.Documents.map((r) => ({ ...r, Title: r.Kind ? `${r.Kind}` : 'Document', Link: '', File: '', 'File name': '', Notes: '' })),
    Places: t.Places.map((r) => (sleepPlaces.has(r.ID) ? { ...r, Lat: round(r.Lat ?? ''), Lng: round(r.Lng ?? '') } : r)),
    Checklist: t.Checklist.map((r) => ({ ...r, Link: bareLink(r.Link ?? '') })),
  }
  const settings = Object.fromEntries(Object.entries(doc.settings).filter(([k]) => !k.startsWith('planned ')).map(([k, v]) => [k, hideSecrets(v)]))
  return {
    ...doc,
    settings,
    tabs: Object.fromEntries(Object.entries(tabs).map(([name, rows]) => [name, rows.map(scrubRow)])) as TripDoc['tabs'],
  }
}
