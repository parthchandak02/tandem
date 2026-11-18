// Planned budget computed from raw tabs. Overview stays a human summary; this is the app's own sum.
//
// Bookings overlap Itinerary and Stays, since most bookings exist to pay for an item or a stay.
// A booking's cost only counts when nothing else carries it (for example visas).

import { toHome, type Booking, type Item, type Stay, type Trip } from './trip'

export const itemCost = (trip: Trip, i: Item): number =>
  i.costTotal ?? (i.costPerPerson === null ? 0 : i.costPerPerson * Math.max(trip.travellers.length, 1))

export function nights(s: Stay): number {
  if (!s.checkIn || !s.checkOut) return 0
  const n = Math.round((Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000)
  // A swapped or unreadable pair must not invent negative nights (that undercounts the budget).
  return Number.isFinite(n) && n > 0 ? n : 0
}

export const stayCost = (s: Stay): number => s.total ?? (s.pricePerNight ?? 0) * nights(s)

export interface BudgetLine {
  label: string
  local: number
  home: number
}
export interface Budget {
  lines: BudgetLine[]
  optional: BudgetLine
  total: BudgetLine
  committed: BudgetLine
}

export function computeBudget(trip: Trip): Budget {
  const sum = (entries: { amount: number; currency: string }[], label: string): BudgetLine => {
    let local = 0
    let home = 0
    for (const e of entries) {
      home += toHome(trip, e.amount, e.currency)
      local += e.currency === trip.homeCurrency ? e.amount / (trip.fxRate || 1) : e.amount
    }
    return { label, local: Math.round(local), home: Math.round(home) }
  }
  const costed = (i: Item) => ({ amount: itemCost(trip, i), currency: i.currency })

  const planned = trip.items.filter((i) => i.status !== 'Skip' && i.status !== 'Optional' && i.kind !== 'Alternative')
  const optional = trip.items.filter((i) => i.status === 'Optional')
  const picks = trip.stays.filter((s) => s.pick === 'Pick')

  const carried = new Set<string>()
  for (const i of [...planned, ...optional]) {
    if (i.status !== 'Optional' && itemCost(trip, i) <= 0) continue
    if (i.bookingId) carried.add(i.bookingId)
    for (const b of trip.bookings) if (b.itemIds.includes(i.id)) carried.add(b.id)
  }
  for (const s of picks) if (s.bookingId && stayCost(s) > 0) carried.add(s.bookingId)
  const standalone = (b: Booking) => !carried.has(b.id) && b.costTotal !== null

  const lines = [
    sum(planned.map(costed), 'Flights, activities and car'),
    sum(picks.map((s) => ({ amount: stayCost(s), currency: s.currency })), 'Stays'),
    sum(
      trip.bookings.filter(standalone).map((b) => ({ amount: b.costTotal as number, currency: b.currency })),
      'Other bookings',
    ),
    ...trip.plannedExtras.map((x) => sum([{ amount: x.amount, currency: trip.localCurrency }], x.label)),
  ]
  const optionalLine = sum(optional.map(costed), 'Optional extras')
  const add = (label: string, parts: BudgetLine[]): BudgetLine => ({
    label,
    local: parts.reduce((n, l) => n + l.local, 0),
    home: parts.reduce((n, l) => n + l.home, 0),
  })
  return {
    lines,
    optional: optionalLine,
    total: add('Total', lines),
    committed: sum(
      trip.bookings.filter((b) => b.booked && b.costTotal !== null).map((b) => ({ amount: b.costTotal as number, currency: b.currency })),
      'Committed',
    ),
  }
}

export function spent(trip: Trip): { byCategory: BudgetLine[]; total: BudgetLine } {
  const groups = new Map<string, BudgetLine>()
  const total: BudgetLine = { label: 'Total spent', local: 0, home: 0 }
  for (const e of trip.expenses) {
    const amount = e.amount ?? 0
    const home = toHome(trip, amount, e.currency)
    const local = e.currency === trip.homeCurrency ? amount / (trip.fxRate || 1) : amount
    const line = groups.get(e.category) ?? { label: e.category, local: 0, home: 0 }
    line.local += local
    line.home += home
    groups.set(e.category, line)
    total.local += local
    total.home += home
  }
  return { byCategory: [...groups.values()], total }
}

export interface Settlement {
  paid: { name: string; local: number }[]
  /** Who pays whom to even up, in the trip's local currency. Null when even. */
  owes: { from: string; to: string; local: number } | null
}

/** Shared costs split equally. Spending by anyone not on the trip is left out. */
export function settle(trip: Trip): Settlement {
  const totals = new Map(trip.travellers.map((t) => [t, 0]))
  for (const e of trip.expenses) {
    if (!totals.has(e.paidBy)) continue
    const amount = e.amount ?? 0
    const local = e.currency === trip.homeCurrency ? amount / (trip.fxRate || 1) : amount
    totals.set(e.paidBy, (totals.get(e.paidBy) as number) + local)
  }
  const paid = [...totals].map(([name, local]) => ({ name, local: Math.round(local) }))
  if (paid.length !== 2) return { paid, owes: null }
  const [a, b] = paid
  const gap = Math.round(Math.abs(a.local - b.local) / 2)
  if (!gap) return { paid, owes: null }
  return { paid, owes: a.local > b.local ? { from: b.name, to: a.name, local: gap } : { from: a.name, to: b.name, local: gap } }
}
