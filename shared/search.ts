// Finds anything in a trip. Every word typed must appear, and accents don't matter, so "kaikoura"
// finds Kaikōura.
import type { Item, Trip } from './trip'

export type Target =
  | { to: 'item'; item: Item }
  | { to: 'list'; hash: string }
  | { to: 'place'; placeId: string }
  | { to: 'spot'; spot: Spot }

/** A place found by searching the map, not yet in the trip. */
export interface Spot {
  name: string
  lat: number
  lng: number
  detail: string
}

export interface Hit {
  key: string
  group: string
  title: string
  note: string
  target: Target
}

const LIMIT = 40
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function search(trip: Trip, query: string): Hit[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const matches = (...fields: string[]) => {
    const text = fold(fields.join(' '))
    return words.every((w) => text.includes(w))
  }
  const hits: Hit[] = []
  for (const i of trip.items) {
    if (matches(i.plan, i.where, i.notes, i.planB)) hits.push({ key: i.id, group: 'Plan', title: i.plan, note: `Day ${i.day}${i.status === 'Skip' ? ', skipped' : ''}`, target: { to: 'item', item: i } })
  }
  for (const s of trip.stays) {
    if (matches(s.place, s.base, s.address, s.why, s.tip)) hits.push({ key: s.id, group: 'Stays', title: s.place, note: `${s.base}${s.pick === 'Pick' ? ', in the plan' : ', other option'}`, target: { to: 'list', hash: 'Lists/Stays' } })
  }
  for (const b of trip.bookings) {
    if (matches(b.what, b.terms, b.confirmation)) hits.push({ key: b.id, group: 'Bookings', title: b.what, note: b.booked ? 'Booked' : 'Not booked yet', target: { to: 'list', hash: 'Lists/Bookings' } })
  }
  for (const f of trip.flights) {
    if (matches(f.flightNumber, f.airline, f.from, f.to)) hits.push({ key: f.id, group: 'Flights', title: `${f.flightNumber} ${f.from} to ${f.to}`, note: f.airline, target: { to: 'list', hash: 'Lists/Flights' } })
  }
  for (const c of trip.checklist) {
    if (matches(c.task, c.category, c.notes)) hits.push({ key: c.id, group: 'Checklist', title: c.task, note: c.category, target: { to: 'list', hash: 'Lists/Checklist' } })
  }
  for (const w of trip.wishlist) {
    if (matches(w.wish, w.whereWhy)) hits.push({ key: w.id, group: 'Ideas', title: w.wish, note: w.inPlan === 'In plan' ? 'In the plan' : 'Not in the plan', target: { to: 'list', hash: 'Lists/Ideas' } })
  }
  for (const p of trip.places) {
    if (matches(p.name)) hits.push({ key: p.id, group: 'Places', title: p.name, note: p.kind, target: { to: 'place', placeId: p.id } })
  }
  return hits.slice(0, LIMIT)
}
