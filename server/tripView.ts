// What get_trip shows Claude. A whole trip as JSON is far larger than an MCP client will accept
// (the NZ trip was 163k characters), so the default is one short line per row with every ID,
// state and link between rows, and full rows come on request by day, ID or section.
import { dayStops } from '../shared/map'
import { dayItems, isOptional } from '../shared/time'
import { claimedBy } from '../shared/booking'
import type { Trip } from '../shared/trip'
import type { Person } from '../shared/people'
import type { Problem } from '../shared/validate'
import type { Alert } from '../shared/alerts'
import { tripBalance } from '../shared/balance'

/** Most an MCP tool result may be. Clients reject results over about 25k tokens. */
export const MAX_CHARS = 60_000

export const SECTIONS = ['days', 'items', 'stays', 'bookings', 'flights', 'expenses', 'checklist', 'wishlist', 'places', 'documents', 'deleted'] as const
export type Section = (typeof SECTIONS)[number]

/** Cuts text that would be too long for the client, and says how to ask for less. */
export function capped(text: string, hint: string, max = MAX_CHARS): string {
  if (text.length <= max) return text
  const cut = text.lastIndexOf('\n', max - 300)
  return `${text.slice(0, cut > 0 ? cut : max - 300)}\n\n[Cut at ${cut > 0 ? cut : max - 300} of ${text.length} characters. ${hint}]`
}

/**
 * Drops rows from the end of the longest lists until the JSON fits, and says what was left out,
 * so a large request still comes back as valid JSON.
 */
export function fitJson(value: Record<string, unknown>, max = MAX_CHARS): Record<string, unknown> {
  const lists: { owner: Record<string, unknown>; key: string; path: string; total: number }[] = []
  const find = (o: Record<string, unknown>, path: string) => {
    for (const [k, v] of Object.entries(o)) {
      if (Array.isArray(v)) lists.push({ owner: o, key: k, path: path + k, total: v.length })
      else if (v && typeof v === 'object') find(v as Record<string, unknown>, `${path}${k}.`)
    }
  }
  find(value, '')
  let size = JSON.stringify(value).length
  while (size > max - 400) {
    const longest = lists.map((l) => ({ l, n: JSON.stringify(l.owner[l.key]).length })).sort((a, b) => b.n - a.n)[0]
    const list = longest?.l.owner[longest.l.key] as unknown[] | undefined
    if (!list?.length) break
    list.pop()
    size = JSON.stringify(value).length
  }
  const cut = lists.filter((l) => (l.owner[l.key] as unknown[]).length < l.total).map((l) => `${l.path}: ${(l.owner[l.key] as unknown[]).length} of ${l.total}`)
  return cut.length ? { ...value, cut: `Too large to send whole, so some rows were left out (${cut.join('; ')}). Ask for fewer: ids for the rest, or one section at a time.` } : value
}

/** Keeps the first n of a list and says how many were left out. */
export function firstOf<T>(list: T[], n: number): { shown: T[]; more: number } {
  return { shown: list.slice(0, n), more: Math.max(0, list.length - n) }
}

const join = (parts: (string | number | false | null | undefined)[]) => parts.filter(Boolean).join(' | ')
const money = (n: number | null, cur: string) => (n === null || n === undefined ? '' : `${Math.round(n * 100) / 100} ${cur}`.trim())
const hours = (m: number) => Math.round(m / 30) / 2

/** A full row for Claude: no audit stamps, no empty fields, photos as a count. */
export function fullRow(row: object): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (k === 'updatedAt' || k === 'updatedBy' || v === '' || v === null || v === undefined) continue
    if (Array.isArray(v) && !v.length) continue
    if (k === 'research' && v && typeof v === 'object') {
      const r = fullRow(v as object)
      if (Array.isArray(r.photos)) r.photos = r.photos.length
      if (Object.keys(r).length) out[k] = r
      continue
    }
    out[k] = v
  }
  return out
}

export interface Extras {
  people: Person[]
  problems: Problem[]
  alerts: Alert[]
}

/** The whole trip in a few lines per day: enough to plan and edit, with every ID. */
export function tripOverview(t: Trip, x: Extras): string {
  const out: string[] = []
  const booking = new Map(t.bookings.map((b) => [b.id, b]))
  const bookedLabel = (id: string) => (id ? `${id} ${booking.get(id)?.booked ? 'Booked' : 'Not booked'}` : '')
  out.push(`# ${t.name} (${t.id})`)
  out.push(join([`${t.startDate} to ${t.endDate}`, t.timeZone, `local ${t.localCurrency}`, `home ${t.homeCurrency}`, t.fxRate ? `fx ${t.fxRate}` : '']))
  out.push(`Travellers: ${x.people.map((p) => join([p.name, p.rentalCar && `car ${p.rentalCar}`, p.codes.length && `codes ${p.codes.map((c) => c.label).join(', ')}`])).join('; ')}`)
  const errors = x.problems.filter((p) => p.level === 'error').length
  out.push(`Checks: ${errors} errors, ${x.problems.length - errors} warnings (check_trip). Alerts now: ${x.alerts.length ? x.alerts.map((a) => `${a.urgent ? '!' : ''}${a.title}`).join('; ') : 'none'} (get_alerts).`)

  out.push('', '## Days', 'Plan: id | time | kind | plan | status | mix | place | booking | notes. "+notes" means notes, link or plan B are in the full row.')
  const balance = new Map(tripBalance(t).map((b) => [b.day, b]))
  const days = [...new Set([...t.days.map((d) => d.day), ...t.items.map((i) => i.day)])].sort((a, b) => a - b)
  for (const n of days) {
    const d = t.days.find((x) => x.day === n)
    const b = balance.get(n)
    const mix = b ? Object.entries(b.minutes).filter(([, m]) => m).map(([k, m]) => `${k} ${hours(m)}h`).join(', ') : ''
    const route = dayStops(t, n).map((p) => p.name).join(' > ')
    out.push('', join([`Day ${n} ${d?.date ?? ''}`.trim(), d?.title, d?.nightAt && `night ${d.nightAt}`, mix && `${mix}${b?.estimated ? ' (est)' : ''}`, b && `lunch ${b.lunch || '-'}, dinner ${b.dinner || '-'}`, route && `route ${route}`, d?.id]))
    const line = (i: Trip['items'][number]) => '  ' + join([
      i.id, i.start ? `${i.start}${i.end ? `-${i.end}` : ''}${i.timeZone ? ` ${i.timeZone}` : ''}` : i.slot, i.kind, i.plan, i.status, i.done && 'done',
      i.rating !== null && i.rating !== undefined && `rated ${i.rating}`, i.mix, i.meal, i.placeId || (i.where && `at ${i.where}`), bookedLabel(i.bookingId),
      money(i.costTotal, i.currency), (i.notes || i.link || i.planB) && '+notes',
    ])
    for (const i of dayItems(t, n)) out.push(line(i))
    const optional = t.items.filter((i) => i.day === n && isOptional(i))
    if (optional.length) { out.push('  Optional:'); for (const i of optional) out.push('  ' + line(i)) }
    const skipped = t.items.filter((i) => i.day === n && i.status === 'Skip')
    if (skipped.length) out.push(`  Skipped: ${skipped.map((i) => `${i.id} ${i.plan}`).join('; ')}`)
  }

  if (t.stays.length) {
    out.push('', '## Stays', 'id | base | place | nights | pick | kind | price | cancel | booking | place')
    for (const s of t.stays) out.push(join([
      s.id, s.base, s.place, `${s.checkIn} to ${s.checkOut}`, s.pick, s.kind, s.pricePerNight !== null ? `${money(s.pricePerNight, s.currency)}/night` : money(s.total, s.currency),
      s.refundable === true ? `free cancel${s.cancelBy ? ` by ${s.cancelBy}` : ''}` : s.refundable === false ? 'non-refundable' : '', bookedLabel(s.bookingId), s.placeId, s.rating, s.votes.length && `votes ${s.votes.join(', ')}`,
    ]))
  }
  if (t.bookings.length) {
    out.push('', '## Bookings', 'id | what | kind | state | book by | priority | for | cost | cancel by | plans')
    for (const b of t.bookings) out.push(join([
      b.id, b.what, b.kind, b.booked ? `Booked${b.confirmation ? ` ${b.confirmation}` : ''}${b.bookedBy ? ` by ${b.bookedBy}` : ''}` : claimedBy(b, Date.now()) ? `Being booked by ${claimedBy(b, Date.now())}` : 'Not booked',
      b.bookBy && `by ${b.bookBy}`, b.priority, b.forWhen, money(b.costTotal, b.currency), b.cancelBy && `cancel by ${b.cancelBy}`, b.itemIds.length && b.itemIds.join(', '),
    ]))
  }
  if (t.flights.length) {
    out.push('', '## Flights')
    for (const f of t.flights) out.push(join([f.id, `${f.airline} ${f.flightNumber}`.trim(), `${f.from} to ${f.to}`, `${f.depart} to ${f.arrive}`, f.seat && `seats ${f.seat}`, f.confirmation, bookedLabel(f.bookingId)]))
  }
  if (t.checklist.length) {
    out.push('', '## Checklist')
    for (const c of t.checklist) out.push(join([c.id, c.count > 1 ? `${c.count} x ${c.task}` : c.task, c.category, c.category === 'Packing' && (c.forWho || 'shared'), c.group, c.toBuy && 'to buy', c.due && `due ${c.due}`, c.done ? 'done' : 'not done', (c.notes || c.link) && '+notes']))
  }
  if (t.wishlist.length) {
    out.push('', '## Ideas')
    for (const w of t.wishlist) out.push(join([w.id, w.wish, w.priority, w.inPlan && `in plan ${w.inPlan}`, w.itemIds.length && w.itemIds.join(', ')]))
  }
  if (t.expenses.length) {
    const totals = new Map<string, number>()
    for (const e of t.expenses) totals.set(e.currency || t.localCurrency, (totals.get(e.currency || t.localCurrency) ?? 0) + (e.amount ?? 0))
    const { shown, more } = firstOf([...t.expenses].sort((a, b) => b.date.localeCompare(a.date)), 20)
    out.push('', `## Expenses: ${t.expenses.length}, total ${[...totals].map(([c, n]) => money(n, c)).join(' + ')}`)
    for (const e of shown) out.push(join([e.id, e.date, e.description, e.category, money(e.amount, e.currency), e.paidBy && `paid by ${e.paidBy}`, e.itemId]))
    if (more) out.push(`(${more} older: sections ["expenses"])`)
  }
  if (t.places.length) {
    out.push('', '## Places', t.places.map((p) => `${p.id} ${p.name}${p.kind ? ` (${p.kind})` : ''}`).join('; '))
  }
  if (t.documents.length) {
    out.push('', '## Documents')
    for (const d of t.documents) out.push(join([d.id, d.title, d.kind, d.forWho && `for ${d.forWho}`, d.linkedTo.length && `on ${d.linkedTo.join(', ')}`]))
  }
  if (t.deleted.length) out.push('', `## Removed (restore can bring back)`, t.deleted.map((d) => `${d.id} ${d.label}`).join('; '))

  out.push('', 'More: get_trip with day (one day in full), ids (any rows in full) or sections (whole sections in full, like ["stays"]).')
  return out.join('\n')
}

/** Full rows for one day: the day, its plans, the stays for that night and the bookings they use. */
export function dayDetail(t: Trip, n: number) {
  const day = t.days.find((d) => d.day === n)
  const items = t.items.filter((i) => i.day === n)
  const date = day?.date ?? items[0]?.date ?? ''
  const stays = t.stays.filter((s) => date && s.checkIn <= date && date < s.checkOut)
  const ids = new Set([...items.map((i) => i.bookingId), ...stays.map((s) => s.bookingId)].filter(Boolean))
  const bookings = t.bookings.filter((b) => ids.has(b.id) || b.itemIds.some((id) => items.some((i) => i.id === id)))
  const b = tripBalance(t).find((x) => x.day === n)
  return {
    day: day ? { ...fullRow(day), photo: undefined, photoCredit: undefined, route: dayStops(t, n).map((p) => p.name) } : null,
    balance: b ? { hours: Object.fromEntries(Object.entries(b.minutes).filter(([, m]) => m).map(([k, m]) => [k, hours(m)])), estimated: b.estimated, lunch: b.lunch, dinner: b.dinner } : null,
    items: items.map(fullRow), stays: stays.map(fullRow), bookings: bookings.map(fullRow),
  }
}

/** Full rows by ID, from any tab. */
export function rowsById(t: Trip, ids: string[]) {
  const all: { id: string }[] = [...t.days, ...t.items, ...t.stays, ...t.bookings, ...t.flights, ...t.expenses, ...t.checklist, ...t.wishlist, ...t.places, ...t.documents]
  const found = ids.map((id) => all.find((r) => r.id === id)).filter((r): r is { id: string } => !!r)
  return { rows: found.map(fullRow), missing: ids.filter((id) => !all.some((r) => r.id === id)) }
}

/** Whole sections, every row in full. */
export function sectionRows(t: Trip, sections: Section[]) {
  return Object.fromEntries(sections.map((s) => [s, s === 'deleted' ? t.deleted : (t[s] as object[]).map((r) => {
    const row = fullRow(r)
    if (s === 'days') { delete row.photo; delete row.photoCredit; row.route = dayStops(t, (r as { day: number }).day).map((p) => p.name) }
    return row
  })]))
}
