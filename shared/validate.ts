// The health checks. One function per rule so each can be tested against the problem it was
// written for. Same rules for the app and for Claude (via check_trip or the playbook).

import { dayPhoto, mainPlans } from './dayPhoto'
import { computeBudget } from './budget'
import { hours, mixOf, tripBalance, type DayBalance } from './balance'
import { clock, dayItems, itemDate, itemEnd, itemStart, isActive, startMinutes } from './time'
import type { Item, Trip } from './trip'

export interface Problem {
  rule: string
  level: 'error' | 'warning'
  message: string
  day?: number
  ids: string[]
}

type Rule = (trip: Trip, today: string) => Problem[]

const byDay = (trip: Trip) => {
  const map = new Map<number, Item[]>()
  for (const i of trip.items) {
    if (!map.has(i.day)) map.set(i.day, [])
    map.get(i.day)!.push(i)
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0])
}

const short = (i: Item) => (i.plan.length > 44 ? `${i.plan.slice(0, 42)}...` : i.plan)

const overlaps: Rule = (trip) => {
  const out: Problem[] = []
  for (const [day, items] of byDay(trip)) {
    const timed = items
      .filter((i) => i.start && isActive(i))
      .map((i) => ({ i, s: itemStart(trip, i), e: itemEnd(trip, i) }))
      .filter((x): x is { i: Item; s: number; e: number } => x.s !== null && x.e !== null)
      .sort((a, b) => a.s - b.s)
    for (let a = 0; a < timed.length; a++) {
      for (let b = a + 1; b < timed.length; b++) {
        if (timed[b].s < timed[a].e) {
          out.push({
            rule: 'overlap',
            level: 'error',
            day,
            ids: [timed[a].i.id, timed[b].i.id],
            message: `Day ${day}: "${short(timed[a].i)}" (${clock(timed[a].i.start)}) overlaps "${short(timed[b].i)}" (${clock(timed[b].i.start)})`,
          })
        }
      }
    }
  }
  return out
}

const outOfOrder: Rule = (trip) => {
  const out: Problem[] = []
  for (const [day, rows] of byDay(trip)) {
    // A day dragged into its own order is read in that order; otherwise in the order it was written.
    const active = rows.filter(isActive)
    const items = active.some((i) => i.order !== null) ? dayItems(trip, day).filter(isActive) : active
    let prev: Item | null = null
    for (const i of items) {
      if (!i.start) continue
      if (prev && (startMinutes(i) as number) < (startMinutes(prev) as number)) {
        out.push({
          rule: 'order',
          level: 'warning',
          day,
          ids: [prev.id, i.id],
          message: `Day ${day}: ${clock(i.start)} "${short(i)}" is listed after ${clock(prev.start)} "${short(prev)}"`,
        })
      }
      prev = i
    }
  }
  return out
}

const missingStart: Rule = (trip) =>
  trip.items
    .filter((i) => (i.status === 'Booked' || i.status === 'To book') && !i.start)
    .map((i) => ({
      rule: 'no-start',
      level: 'error' as const,
      day: i.day,
      ids: [i.id],
      message: `Day ${i.day}: "${short(i)}" is ${i.status} with no Start time`,
    }))

const dateMismatch: Rule = (trip) => {
  const dates = new Map(trip.days.map((d) => [d.day, d.date]))
  return trip.items
    .filter((i) => i.date && dates.get(i.day) && dates.get(i.day) !== i.date)
    .map((i) => ({
      rule: 'date-mismatch',
      level: 'error' as const,
      day: i.day,
      ids: [i.id],
      message: `Day ${i.day} is ${dates.get(i.day)} but "${short(i)}" is dated ${i.date}`,
    }))
}

const CHEAP_KINDS = new Set(['Meal', 'Free time'])
const CHEAP_LIMIT = 500 // Above a tasting menu (NZ$490), below a mislabelled activity (NZ$805)

const costDisagrees: Rule = (trip) =>
  trip.items
    .filter((i) => CHEAP_KINDS.has(i.kind) && (i.costPerPerson ?? 0) > CHEAP_LIMIT)
    .map((i) => ({
      rule: 'cost-mismatch',
      level: 'warning' as const,
      day: i.day,
      ids: [i.id],
      message: `Day ${i.day}: "${short(i)}" is a ${i.kind} at ${i.costPerPerson} per person, so the row may hold another item's cost`,
    }))

// Two-word capitalised names ("Point Kean") plus Maps URLs. Where alone is too coarse: two honest
// stops can share "Kaikōura Peninsula".
const names = (i: Item) => {
  const words = i.plan.match(/\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)+/gu) ?? []
  const set = new Set(words.map((w) => w.toLowerCase()))
  if (i.mapsUrl) set.add(i.mapsUrl)
  return set
}

const samePlaceTwice: Rule = (trip) => {
  const out: Problem[] = []
  for (const [day, items] of byDay(trip)) {
    const stops = items.filter((i) => isActive(i) && i.kind !== 'Drive' && i.kind !== 'Flight')
    for (let a = 0; a < stops.length; a++) {
      for (let b = a + 1; b < stops.length; b++) {
        const left = names(stops[a])
        const shared = [...names(stops[b])].find((n) => left.has(n))
        if (shared) {
          out.push({
            rule: 'same-place',
            level: 'warning',
            day,
            ids: [stops[a].id, stops[b].id],
            message: `Day ${day}: "${short(stops[a])}" and "${short(stops[b])}" are at the same place`,
          })
        }
      }
    }
  }
  return out
}

const toBookUnlinked: Rule = (trip) => {
  const bookings = new Map(trip.bookings.map((b) => [b.id, b]))
  const linked = new Set(trip.bookings.flatMap((b) => b.itemIds))
  return trip.items
    .filter((i) => i.status === 'To book' && !bookings.has(i.bookingId) && !linked.has(i.id))
    .map((i) => ({
      rule: 'no-booking-row',
      level: 'warning' as const,
      day: i.day,
      ids: [i.id],
      message: `Day ${i.day}: "${short(i)}" is To book but has no Bookings row`,
    }))
}

const deadlines: Rule = (trip, today) => {
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  return trip.bookings
    .filter((b) => !b.booked && b.bookBy && b.bookBy <= limit)
    .map((b) => ({
      rule: 'deadline',
      level: 'error' as const,
      ids: [b.id],
      message: `${b.what}: book by ${b.bookBy}${b.bookBy < today ? ' has passed' : ' is within 7 days'}`,
    }))
}

const eachNight = (from: string, to: string) => {
  const out: string[] = []
  for (let t = Date.parse(from); t < Date.parse(to); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

const NO_STAY = new Set(['transit', 'none'])

const nightGaps: Rule = (trip) => {
  if (!trip.startDate || !trip.endDate) return []
  const picks = trip.stays.filter((s) => s.pick === 'Pick')
  const transit = new Set(trip.days.filter((d) => NO_STAY.has(d.nightAt.toLowerCase())).map((d) => d.date))
  return eachNight(trip.startDate, trip.endDate)
    .filter((n) => !transit.has(n) && !picks.some((s) => s.checkIn <= n && n < s.checkOut))
    .map((n) => ({
      rule: 'no-stay',
      level: 'error' as const,
      day: trip.days.find((d) => d.date === n)?.day,
      ids: [],
      message: `Night of ${n} has no stay marked Pick`,
    }))
}

const doublePicks: Rule = (trip) => {
  const out: Problem[] = []
  const picks = trip.stays.filter((s) => s.pick === 'Pick' && s.checkIn && s.checkOut)
  const seen = new Map<string, string>()
  for (const s of picks) {
    for (const n of eachNight(s.checkIn, s.checkOut)) {
      const key = `${s.base}|${n}`
      const other = seen.get(key)
      if (other) {
        out.push({ rule: 'double-pick', level: 'error', ids: [other, s.id], message: `${s.base}: more than one Pick for the night of ${n}` })
      }
      seen.set(key, s.id)
    }
  }
  return out
}

const requiredColumns: Rule = (trip) => {
  const out: Problem[] = []
  for (const i of trip.items) {
    const missing = [!Number.isFinite(i.day) && 'Day', !i.plan && 'Plan', !i.status && 'Status'].filter(Boolean)
    if (missing.length) {
      out.push({
        rule: 'required',
        level: 'error',
        day: Number.isFinite(i.day) ? i.day : undefined,
        ids: [i.id],
        message: `${i.id} "${short(i)}" is missing ${missing.join(', ')}`,
      })
    }
  }
  for (const o of trip.doc.orphans) {
    out.push({ rule: 'required', level: 'error', ids: [], message: `${o.tab} row ${o.row} has no ID: ${o.text}` })
  }
  return out
}

const longDriveHard: Rule = (trip) => {
  const out: Problem[] = []
  for (const [day, items] of byDay(trip)) {
    const active = items.filter(isActive)
    const drive = active.find((i) => {
      if (i.kind !== 'Drive') return false
      const s = itemStart(trip, i)
      const e = itemEnd(trip, i)
      return s !== null && e !== null && e - s > 4 * 3600_000
    })
    const hard = active.find((i) => i.energy === 'Hard')
    if (drive && hard) {
      out.push({
        rule: 'drive-hard',
        level: 'warning',
        day,
        ids: [drive.id, hard.id],
        message: `Day ${day}: long drive on the same day as "${short(hard)}"`,
      })
    }
  }
  return out
}

const flightMismatch: Rule = (trip) => {
  const flightItems = trip.items.filter((i) => i.kind === 'Flight' && i.status !== 'Skip')
  const out: Problem[] = []
  const matches = (i: Item, number: string) => i.plan.toUpperCase().replace(/\s/g, '').includes(number)
  for (const leg of trip.flights) {
    const number = leg.flightNumber.toUpperCase().replace(/\s/g, '')
    const item = flightItems.find((i) => matches(i, number))
    if (!item) {
      out.push({ rule: 'flight-mismatch', level: 'error', ids: [leg.id], message: `Flight ${leg.flightNumber} has no Itinerary item` })
    } else if (leg.depart && itemDate(trip, item) !== leg.depart.slice(0, 10)) {
      out.push({
        rule: 'flight-mismatch',
        level: 'error',
        day: item.day,
        ids: [leg.id, item.id],
        message: `Flight ${leg.flightNumber} departs ${leg.depart.slice(0, 10)} but its item is dated ${itemDate(trip, item)}`,
      })
    }
  }
  for (const i of flightItems) {
    if (!trip.flights.some((f) => matches(i, f.flightNumber.toUpperCase().replace(/\s/g, '')))) {
      out.push({ rule: 'flight-mismatch', level: 'error', day: i.day, ids: [i.id], message: `Day ${i.day}: "${short(i)}" has no leg on the Flights tab` })
    }
  }
  return out
}

const budgetDrift: Rule = (trip) => {
  const sheet = trip.doc.overviewTotal
  if (sheet === null || sheet === 0) return []
  const app = computeBudget(trip).total.local
  if (Math.abs(app - sheet) / sheet <= 0.01) return []
  return [{
    rule: 'budget-drift',
    level: 'warning',
    ids: [],
    message: `Overview total is ${Math.round(sheet)} but the raw tabs add up to ${app}`,
  }]
}


// Balance: long drives, hard runs, no rest, and meals still open close to leaving.
const runs = (trip: Trip, hit: (b: DayBalance) => boolean, min: number) => {
  const out: number[][] = []
  let run: number[] = []
  for (const b of tripBalance(trip)) {
    if (hit(b)) run.push(b.day)
    else { if (run.length >= min) out.push(run); run = [] }
  }
  if (run.length >= min) out.push(run)
  return out
}
const longTravel: Rule = (trip) =>
  trip.days.flatMap((d) => {
    // Flights don't count: a long-haul day is long whatever you do.
    const road = dayItems(trip, d.day).filter((i) => isActive(i) && i.kind !== 'Flight' && mixOf(i) === 'Travel')
    const minutes = road.reduce((n, i) => {
      const s = itemStart(trip, i)
      const e = itemEnd(trip, i)
      return n + (s !== null && e !== null && e > s ? (e - s) / 60_000 : 0)
    }, 0)
    return minutes > 300 ? [{ rule: 'long-travel', level: 'warning' as const, day: d.day, ids: road.map((i) => i.id), message: `Day ${d.day}: ${hours(minutes)} on the road` }] : []
  })
const adventureStreak: Rule = (trip) =>
  runs(trip, (b) => b.minutes.Adventure >= 240, 3).map((run) => ({ rule: 'adventure-streak', level: 'warning' as const, day: run[0], ids: [], message: `${run.length} big adventure days in a row: Day ${run[0]} to Day ${run[run.length - 1]}` }))
const noRest: Rule = (trip) =>
  // A busy day is one with real plans in it; travel-only days don't break or extend a run.
  runs(trip, (b) => b.minutes.Adventure + b.minutes.Explore >= 120 && b.minutes.Relax < 120, 4).map((run) => ({ rule: 'no-rest', level: 'warning' as const, day: run[0], ids: [], message: `No real rest for ${run.length} days: Day ${run[0]} to Day ${run[run.length - 1]}` }))
const mealsOpen: Rule = (trip, today) => {
  // Only in the last week before leaving, so it doesn't nag months ahead.
  if (!trip.startDate) return []
  const week = new Date(Date.parse(`${trip.startDate}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)
  if (today < week) return []
  return tripBalance(trip)
    .filter((b) => (b.lunch === 'open' || b.dinner === 'open') && (trip.days.find((d) => d.day === b.day)?.date ?? '') >= today)
    .map((b) => ({ rule: 'meals-open', level: 'warning' as const, day: b.day, ids: [], message: `Day ${b.day}: ${[b.lunch === 'open' && 'lunch', b.dinner === 'open' && 'dinner'].filter(Boolean).join(' and ')} not sorted` }))
}

// A day whose plans have places but none of them has a photo falls back to the day's own saved
// photo, which may show something it no longer does. Say which place to give a photo.
const photoOffPlan: Rule = (trip) =>
  // Only for a trip that has started giving places photos; until then every day would warn.
  !trip.places.some((p) => p.photo) ? [] : trip.days.flatMap((d) => {
    const p = dayPhoto(trip, d)
    const main = mainPlans(trip, d.day)[0]
    if (p.from === 'plan' || p.from === 'pinned' || !main) return []
    const place = trip.places.find((x) => x.id === main.placeId)
    return [{ rule: 'photo', level: 'warning' as const, day: d.day, ids: [main.id, ...(place ? [place.id] : [])], message: `Day ${d.day}'s photo isn't from its plans. Add one photo of ${place?.name ?? main.plan} to that place.` }]
  })

// Notes are for what has no field. A long note, or one that repeats a booking's code, belongs in
// the booking's fields instead (Parth, 26 Nov 2026: a flight card was one long paragraph).
const messyNotes: Rule = (trip) =>
  trip.items.flatMap((i) => {
    const b = trip.bookings.find((x) => x.id === i.bookingId || x.itemIds.includes(i.id))
    const repeats = !!b?.confirmation && b.confirmation.length >= 5 && i.notes.includes(b.confirmation)
    // Long notes only matter on booked plans; ideas and options carry research on purpose.
    if ((i.notes.length <= 220 || !b?.booked) && !repeats) return []
    return [{ rule: 'notes', level: 'warning' as const, day: i.day, ids: [i.id, ...(b ? [b.id] : [])], message: `${i.plan}: ${repeats ? 'notes repeat the booking code' : 'notes are long'}. Move facts into the booking's fields and keep notes to two short lines.` }]
  })

export const RULES: Rule[] = [
  overlaps, outOfOrder, missingStart, dateMismatch, costDisagrees, samePlaceTwice, toBookUnlinked,
  deadlines, nightGaps, doublePicks, requiredColumns, longDriveHard, flightMismatch,
  budgetDrift, longTravel, adventureStreak, noRest, mealsOpen, photoOffPlan, messyNotes,
]

export function validate(trip: Trip, today: string): Problem[] {
  const problems = RULES.flatMap((r) => r(trip, today))
  return problems.sort((a, b) => Number(a.level === 'warning') - Number(b.level === 'warning') || (a.day ?? 99) - (b.day ?? 99))
}
