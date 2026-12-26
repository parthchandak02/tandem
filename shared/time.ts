// Time zone logic. A trip can cross zones (NZ honeymoon leaves from Mumbai through
// Singapore), so each item may override the trip zone. Everything is compared as instants.

import { DEFAULT_MINUTES, SLOT_MINUTES } from './format'
import type { Day, Item, Trip } from './trip'

// Making an Intl.DateTimeFormat is slow (a large share of a millisecond on a phone), and the Plan
// asks for one per plan on every render, so each format is made once and kept.
const formats = new Map<string, Intl.DateTimeFormat>()
function format(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(opts)}`
  let f = formats.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts)
    formats.set(key, f)
  }
  return f
}

function offsetMs(instant: number, zone: string): number {
  const parts = format('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - instant
}

/** The same wall clock always gives the same instant, so answers are kept (a few thousand at most). */
const instants = new Map<string, number>()

/** Local wall clock in `zone` to an instant. Second pass handles DST boundaries. */
export function zonedInstant(date: string, minutes: number, zone: string): number {
  const key = `${date}|${minutes}|${zone}`
  const known = instants.get(key)
  if (known !== undefined) return known
  const [y, m, d] = date.split('-').map(Number)
  const wall = Date.UTC(y, m - 1, d, 0, minutes)
  const guess = wall - offsetMs(wall, zone)
  const at = wall - offsetMs(guess, zone)
  if (instants.size > 5000) instants.clear()
  instants.set(key, at)
  return at
}

export const localDate = (instant: number, zone: string) =>
  format('en-CA', { timeZone: zone }).format(new Date(instant))

const hm = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export const itemZone = (trip: Trip, item: Item) => item.timeZone || trip.timeZone

export function itemDate(trip: Trip, item: Item): string {
  return item.date || trip.days.find((d) => d.day === item.day)?.date || ''
}

/** Order within a day: real start, else slot, else as listed. */
export function startMinutes(item: Item): number | null {
  if (item.start) return hm(item.start)
  return SLOT_MINUTES[item.slot] ?? null
}

export function itemStart(trip: Trip, item: Item): number | null {
  const date = itemDate(trip, item)
  const mins = startMinutes(item)
  if (!date || mins === null) return null
  return zonedInstant(date, mins, itemZone(trip, item))
}

export function itemEnd(trip: Trip, item: Item): number | null {
  const start = itemStart(trip, item)
  if (start === null) return null
  if (item.start && item.end) {
    const minutes = hm(item.end) - hm(item.start)
    // End later the same day is the real length, however long the plan is.
    if (minutes > 0) return start + minutes * 60_000
    // End earlier on the clock is an overnight wrap. A short one is real.
    // A long one means Start was moved past End, so use the usual length.
    if (minutes < 0 && minutes + 24 * 60 <= 12 * 60) return start + (minutes + 24 * 60) * 60_000
  }
  return start + (DEFAULT_MINUTES[item.kind] ?? 60) * 60_000
}

/** Something the travellers may or may not do. It waits in the day's Optional list, off the
 * timeline, and nothing that plans the day (next up, reminders, routes, checks) counts it. */
export const isOptional = (item: Item): boolean => item.status === 'Optional'

/** A plan the day is really built around: not skipped, not a backup, not optional. */
export function isActive(item: Item): boolean {
  return item.status !== 'Skip' && item.kind !== 'Alternative' && !isOptional(item)
}

/** A day's optional plans, in the order they were added. */
export const optionalItems = (trip: Trip, day: number): Item[] => trip.items.filter((i) => i.day === day && isOptional(i))

/** The plans a details sheet pages through: the timeline, or the optional list it came from. */
export const sheetItems = (trip: Trip, item: Item): Item[] => (isOptional(item) ? optionalItems(trip, item.day) : dayItems(trip, item.day))

/** What a plan becomes when it moves from the optional list onto the timeline. */
export function plannedStatus(trip: Trip, item: Item): string {
  const booking = trip.bookings.find((b) => b.id === item.bookingId || b.itemIds.includes(item.id))
  return booking?.booked ? 'Booked' : booking ? 'To book' : 'No booking'
}

/** Only a plan with no time can be put anywhere in its day. A start time, or a part of the day like
 * Evening, decides where the rest go. */
export const canReorder = (item: Item): boolean => startMinutes(item) === null

/** The day's timeline. Optional plans are left out; they have their own list.
 * Plans with a time, or a part of the day, always run by the clock; a saved Order only places the
 * rest. A dragged day used to keep its order whatever the times said, so a 1 PM lunch sat below a
 * 5:30 PM kayak (Day 2, 24 Dec 2026). */
export function dayItems(trip: Trip, day: number): Item[] {
  const items = trip.items.filter((i) => i.day === day && i.status !== 'Skip' && !isOptional(i))
  const dragged = items.some((i) => i.order !== null)
  const free = (i: Item) => canReorder(i) && i.order !== null
  // Untimed plans stay after the one they are listed with, or go last on a day someone has dragged.
  let last = -Infinity
  const placed = items.filter((i) => !free(i)).map((item, index) => {
    const start = itemStart(trip, item)
    if (start !== null) last = start
    return { item, index, at: start ?? (dragged ? Infinity : last) }
  })
  const out = placed
    .sort((a, b) => (a.at === b.at ? (a.item.order ?? Infinity) - (b.item.order ?? Infinity) || a.index - b.index : a.at - b.at))
    .map((p) => p.item)
  // Each dragged untimed plan follows the plan it was dropped after, even if that one's time has changed.
  for (const item of items.filter(free).sort((a, b) => a.order! - b.order!)) {
    let after = -1
    out.forEach((o, at) => {
      if (o.order !== null && o.order <= item.order! && (after < 0 || o.order >= out[after].order!)) after = at
    })
    out.splice(after + 1, 0, item)
  }
  return out
}

export interface TodayView {
  phase: 'before' | 'during' | 'after'
  day: Day | null
  now: Item | null
  next: Item | null
  rest: Item[]
  nextAt: number | null
}

export function todayView(trip: Trip, at: number): TodayView {
  const ordered = trip.days.flatMap((d) => dayItems(trip, d.day)).filter(isActive)
  const timed = ordered
    .map((item) => ({ item, start: itemStart(trip, item), end: itemEnd(trip, item) }))
    .filter((x): x is { item: Item; start: number; end: number } => x.start !== null && x.end !== null)
    .sort((a, b) => a.start - b.start)

  const nextEntry = timed.find((x) => x.start > at && !x.item.done) ?? null
  const nowEntry = [...timed].reverse().find((x) => x.start <= at && at < x.end && !x.item.done) ?? null

  const last = trip.days[trip.days.length - 1]
  const date = localDate(at, trip.timeZone)
  const calendarDay = trip.days.find((d) => d.date === date)

  // The trip zone can be ahead of where we are on the way out (NZ is 7.5 h ahead of Mumbai),
  // so an active or upcoming item keeps Today on that item's day until we move past it.
  const upcoming = nextEntry?.item.day ?? null
  let dayNumber: number | null = null
  if (nowEntry) dayNumber = nowEntry.item.day
  else if (calendarDay) dayNumber = upcoming === null ? calendarDay.day : Math.min(calendarDay.day, upcoming)

  const day = trip.days.find((d) => d.day === dayNumber) ?? null
  const phase: TodayView['phase'] = day ? 'during' : last && date > last.date ? 'after' : 'before'
  const rest = day
    ? dayItems(trip, day.day).filter(
        (i) => i.id !== nowEntry?.item.id && i.id !== nextEntry?.item.id && !i.done,
      )
    : []

  return {
    phase,
    day,
    now: nowEntry?.item ?? null,
    next: nextEntry?.item ?? null,
    rest,
    nextAt: nextEntry?.start ?? null,
  }
}

const dateFmt = (opts: Intl.DateTimeFormatOptions) => format('en-GB', { timeZone: 'UTC', ...opts })

/** "Sun 24 Jan" */
export function dayLabel(iso: string): string {
  if (!iso) return ''
  const at = Date.parse(`${iso}T00:00:00Z`)
  // Checklist due and flight depart can skip toIsoDate; a bad value must not crash the screen.
  if (!Number.isFinite(at)) return ''
  return dateFmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(at)).replace(',', '')
}

/** "2027-01-30" as its parts: { weekday: "Sat", date: "30", month: "Jan" }. */
export function dateParts(iso: string): { weekday: string; date: string; month: string } {
  const at = Date.parse(`${iso}T00:00:00Z`)
  if (!iso || !Number.isFinite(at)) return { weekday: '', date: '', month: '' }
  const d = new Date(at)
  return { weekday: dateFmt({ weekday: 'short' }).format(d), date: String(d.getUTCDate()), month: dateFmt({ month: 'short' }).format(d) }
}

/** "09:30" becomes "9:30 AM". Anything that isn't a clock time is shown as it was written. */
export function clock(hhmm: string): string {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})/)
  if (!m) return hhmm
  const h = Number(m[1]) % 24
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

/** "9:30 to 10:30 AM" when both share AM or PM, otherwise "11:30 AM to 1:00 PM". */
export function clockRange(start: string, end: string): string {
  if (!end) return clock(start)
  const a = clock(start)
  const b = clock(end)
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`
}

const ZONE_NAMES: Record<string, string> = {
  'Asia/Kolkata': 'India time', 'Asia/Calcutta': 'India time', 'Asia/Singapore': 'Singapore time', 'Pacific/Auckland': 'NZ time',
  'America/Los_Angeles': 'California time', 'America/New_York': 'New York time', 'Europe/London': 'UK time', 'Asia/Tokyo': 'Japan time',
  'Australia/Sydney': 'Sydney time', 'Asia/Dubai': 'Dubai time',
}

/** A short name for a time zone, like "Singapore time". */
export const zoneName = (zone: string) => ZONE_NAMES[zone] ?? `${zone.split('/').pop()!.replace(/_/g, ' ')} time`

/** When it happens, in 12-hour time. An item in another time zone says which, so a flight's times aren't misread. */
export function whenLabel(item: Item, tripZone?: string): string {
  const when = item.start ? clockRange(item.start, item.end) : item.slot
  return item.start && item.timeZone && tripZone && item.timeZone !== tripZone ? `${when}, ${zoneName(item.timeZone)}` : when
}

export function countdown(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60_000))
  if (mins < 60) return `in ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return mins % 60 ? `in ${hours} h ${mins % 60} min` : `in ${hours} h`
  const days = Math.round(hours / 24)
  return `in ${days} day${days === 1 ? '' : 's'}`
}

export function daysUntil(iso: string, today: string): number {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

export function agoLabel(iso: string | null, at: number): string {
  if (!iso) return 'Not synced yet'
  const mins = Math.floor((at - Date.parse(iso)) / 60_000)
  if (mins < 1) return 'Synced just now'
  if (mins < 60) return `Synced ${mins} min ago`
  const h = Math.floor(mins / 60)
  if (h < 48) return `Synced ${h} h ago`
  return `Synced ${Math.floor(h / 24)} days ago`
}
