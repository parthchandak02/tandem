// Where the money goes: every cost in the plan as one line, so it can be grouped by kind or by
// day, split into booked and still to book. Day-to-day money (food, fuel) can't be booked, so it
// sits in its own colour. Nothing is guessed: things with no price are counted, not filled in.

import { itemCost, nights, stayCost } from './budget'
import { BOOKING_GROUPS, bookingGroup, type BookingGroup } from './booking'
import { toHome, type Item, type Trip } from './trip'

export type SpendGroup = BookingGroup | 'Food and fuel'
export const SPEND_GROUPS: SpendGroup[] = [...BOOKING_GROUPS, 'Food and fuel']

export type LineState = 'booked' | 'todo' | 'daily'

export interface CostLine {
  id: string
  label: string
  group: SpendGroup
  /** Trip day, or null for costs before the trip, like visas. */
  day: number | null
  home: number
  local: number
  state: LineState
  /** For booked lines: the last day to cancel for free, if known. */
  cancelBy: string
  /** What this money pays for, so the line can open it. */
  ref: { type: 'item' | 'stay' | 'booking' | 'extra'; id: string }
  /** Where it gets booked or paid, when known. */
  link: string
}

export interface Unpriced {
  id: string
  label: string
  group: SpendGroup
  ref: CostLine['ref']
}

const ITEM_GROUP: Record<string, BookingGroup> = { Flight: 'Flights', Drive: 'Car', Meal: 'Dining', Stay: 'Stays' }

export function costLines(trip: Trip): { lines: CostLine[]; unpriced: Unpriced[]; optional: number } {
  const money = (amount: number, currency: string) => ({
    home: toHome(trip, amount, currency),
    local: currency === trip.homeCurrency ? amount / (trip.fxRate || 1) : amount,
  })
  const bookingOf = (i: Item) => trip.bookings.find((b) => b.id === i.bookingId || b.itemIds.includes(i.id))
  const lines: CostLine[] = []
  const unpriced: Unpriced[] = []
  const carried = new Set<string>()
  let optional = 0

  for (const i of trip.items) {
    if (i.status === 'Skip' || i.kind === 'Alternative') continue
    const b = bookingOf(i)
    const group = b ? bookingGroup(trip, b) : ITEM_GROUP[i.kind] ?? 'Activities'
    const cost = itemCost(trip, i)
    // An optional plan's booking stays optional too, so it isn't counted again below.
    if (b && i.status === 'Optional') carried.add(b.id)
    if (i.status === 'Optional') {
      optional += money(cost, i.currency).home
      continue
    }
    if (cost > 0) {
      if (b) carried.add(b.id)
      lines.push({ id: i.id, label: i.plan, group, day: i.day, ...money(cost, i.currency), state: b?.booked || i.status === 'Booked' ? 'booked' : 'todo', cancelBy: b?.cancelBy ?? '', ref: { type: 'item', id: i.id }, link: i.link || b?.link || '' })
    } else if (b && b.costTotal === null && (i.status === 'To book' || i.status === 'Verify')) {
      unpriced.push({ id: i.id, label: i.plan, group, ref: { type: 'item', id: i.id } })
    }
  }

  // A stay's cost is spread over its nights, so the day view shows what each night costs.
  for (const s of trip.stays.filter((x) => x.pick === 'Pick')) {
    const b = trip.bookings.find((x) => x.id === s.bookingId)
    const stayTotal = stayCost(s)
    const bookingTotal = stayTotal <= 0 && b && !carried.has(b.id) ? b.costTotal : null
    const alreadyCarried = !!b && carried.has(b.id)
    if (b) carried.add(b.id)
    const total = stayTotal > 0 ? stayTotal : bookingTotal ?? 0
    if (stayTotal <= 0 && bookingTotal === null) {
      if (!alreadyCarried) unpriced.push({ id: s.id, label: s.place, group: 'Stays', ref: { type: 'stay', id: s.id } })
      continue
    }
    if (!total) continue
    const currency = stayTotal > 0 ? s.currency : b?.currency || s.currency
    const n = Math.max(nights(s), 1)
    const first = trip.days.find((d) => d.date === s.checkIn)?.day ?? null
    for (let k = 0; k < n; k++) {
      lines.push({ id: `${s.id}:${k}`, label: n > 1 ? `${s.place}, night ${k + 1}` : s.place, group: 'Stays', day: first === null ? null : first + k, ...money(total / n, currency), state: b?.booked ? 'booked' : 'todo', cancelBy: b?.cancelBy ?? '', ref: { type: 'stay', id: s.id }, link: s.link || b?.link || '' })
    }
  }

  // Bookings nothing else pays for, like visas, insurance or a flight with no plan row.
  for (const b of trip.bookings) {
    if (carried.has(b.id)) continue
    const linked = trip.items.some((i) => i.bookingId === b.id || b.itemIds.includes(i.id))
    if (b.costTotal === null) {
      if (!linked && !/\bfree\b/i.test(b.what)) unpriced.push({ id: b.id, label: b.what, group: bookingGroup(trip, b), ref: { type: 'booking', id: b.id } })
      continue
    }
    const item = trip.items.find((i) => b.itemIds.includes(i.id) || i.bookingId === b.id)
    lines.push({ id: b.id, label: b.what, group: bookingGroup(trip, b), day: item?.day ?? null, ...money(b.costTotal, b.currency), state: b.booked ? 'booked' : 'todo', cancelBy: b.cancelBy, ref: item ? { type: 'item', id: item.id } : { type: 'booking', id: b.id }, link: b.link })
  }

  // Food, fuel and other planned day-to-day money, spread evenly over the trip's days.
  const days = trip.days.filter((d) => d.date)
  for (const x of trip.plannedExtras) {
    const each = money(x.amount / Math.max(days.length, 1), trip.localCurrency)
    for (const d of days) lines.push({ id: `extra:${x.label}:${d.day}`, label: x.label, group: 'Food and fuel', day: d.day, ...each, state: 'daily', cancelBy: '', ref: { type: 'extra', id: x.label }, link: '' })
  }
  return { lines, unpriced, optional: Math.round(optional) }
}

export interface Bucket {
  key: string
  label: string
  /** The day's title, for the day view. */
  hint: string
  booked: number
  todo: number
  daily: number
  total: number
  lines: CostLine[]
}

const bucket = (key: string, label: string, hint: string, lines: CostLine[]): Bucket => {
  const sum = (state: LineState) => Math.round(lines.filter((l) => l.state === state).reduce((n, l) => n + l.home, 0))
  const booked = sum('booked')
  const todo = sum('todo')
  const daily = sum('daily')
  return { key, label, hint, booked, todo, daily, total: booked + todo + daily, lines }
}

/** Merges a stay's nights back into one line for the group view. */
function mergeNights(lines: CostLine[]): CostLine[] {
  const out = new Map<string, CostLine>()
  for (const l of lines) {
    const id = l.id.split(':')[0].startsWith('extra') ? l.id.split(':').slice(0, 2).join(':') : l.id.split(':')[0]
    const prev = out.get(id)
    if (prev) out.set(id, { ...prev, home: prev.home + l.home, local: prev.local + l.local })
    else out.set(id, { ...l, id, label: l.label.replace(/, night \d+$/, '') })
  }
  return [...out.values()]
}

export function byGroup(lines: CostLine[]): Bucket[] {
  return SPEND_GROUPS.map((g) => bucket(g, g, '', mergeNights(lines.filter((l) => l.group === g)))).filter((b) => b.total > 0)
}

export function byDay(trip: Trip, lines: CostLine[]): Bucket[] {
  const before = lines.filter((l) => l.day === null)
  return [
    ...(before.length ? [bucket('before', 'Before the trip', 'Visas, insurance, passes', before)] : []),
    ...trip.days.map((d) => bucket(`day-${d.day}`, `Day ${d.day}`, d.title, lines.filter((l) => l.day === d.day))),
  ].filter((b) => b.total > 0)
}

export interface Summary {
  booked: number
  todo: number
  daily: number
  total: number
  perPerson: number
  /** Booked money you'd get back by cancelling today, and booked money with no free-cancel date. */
  refundable: number
  notRefundable: number
}

export function summarise(trip: Trip, lines: CostLine[], today: string): Summary {
  const sum = (f: (l: CostLine) => boolean) => Math.round(lines.filter(f).reduce((n, l) => n + l.home, 0))
  const booked = sum((l) => l.state === 'booked')
  const todo = sum((l) => l.state === 'todo')
  const daily = sum((l) => l.state === 'daily')
  const refundable = sum((l) => l.state === 'booked' && !!l.cancelBy && l.cancelBy >= today)
  return { booked, todo, daily, total: booked + todo + daily, perPerson: Math.round((booked + todo + daily) / Math.max(trip.travellers.length, 1)), refundable, notRefundable: booked - refundable }
}
