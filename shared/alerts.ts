// Every reminder Tandem gives, worked out from the trip itself. The phone shows them as a list and
// the Mac mini sends the same ones as notifications, so the two can never disagree. Nothing is
// stored: a reminder about a booking simply stops once it's booked.

import { claimedBy } from './booking'
import { toIsoDate } from './doc'
import { dayLabel, dayItems, isActive, itemStart, localDate, whenLabel, zonedInstant } from './time'
import type { Trip } from './trip'
import type { AlertKind } from './notify'
import { look, mainReading, rough, temp, weatherLine, type TempUnit, type TripWeather } from './weather'

export interface Alert {
  /** Stable, so a notification goes out once. */
  key: string
  kind: AlertKind
  title: string
  body: string
  /** Where in the app it leads, as a hash. */
  url: string
  urgent: boolean
  /** When it's due, and when it's no longer worth showing. */
  at: number
  until: number
}

const HOUR = 3_600_000
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const names = (xs: string[], max = 3) => (xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} and ${xs.length - max} more`)
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

function group<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    if (k) out.set(k, [...(out.get(k) ?? []), x])
  }
  return out
}

export interface AlertOptions {
  now: number
  /** The phone's time zone. Morning reminders come at 9 AM wherever the phone is. */
  zone: string
  weather?: TripWeather | null
  unit?: TempUnit
}

/** Every reminder for a trip, past and future. Use dueAlerts or upcomingAlerts to pick from them. */
export function allAlerts(trip: Trip, opts: AlertOptions): Alert[] {
  const { now, zone } = opts
  const unit = opts.unit ?? 'F'
  const at = (date: string, hour: number, minute = 0) => zonedInstant(date, hour * 60 + minute, zone)
  const endOf = (date: string) => at(shift(date, 1), 0)
  const out: Alert[] = []

  // Bookings: three days ahead, on the day, and from the day after until it's booked or the trip is
  // over. It used to stop a week after the date, so a weeks-late stay left the bell (26 Nov 2026).
  // A push still goes out once: sends are keyed and remembered.
  for (const [date, list] of group(trip.bookings.filter((b) => !b.booked), (b) => b.bookBy)) {
    const what = names(list.map((b) => b.what))
    const n = list.length
    const mine = list.filter((b) => claimedBy(b, now))
    const note = mine.length ? ` ${names(mine.map((b) => `${claimedBy(b, now)} is booking ${b.what}`), 2)}.` : ''
    out.push(
      { key: `book:${date}:-3`, kind: 'book', title: `${plural(n, 'booking')} due ${dayLabel(date)}`, body: what + note, url: '#Lists/Bookings', urgent: false, at: at(shift(date, -3), 9), until: at(date, 9) },
      { key: `book:${date}:0`, kind: 'book', title: n === 1 ? 'Book today' : `${n} bookings due today`, body: what + note, url: '#Lists/Bookings', urgent: true, at: at(date, 9), until: endOf(date) },
      { key: `book:${date}:+1`, kind: 'book', title: `${plural(n, 'booking')} past due`, body: `${what}. Still worth booking, but check they're available.`, url: '#Lists/Bookings', urgent: true, at: at(shift(date, 1), 9), until: endOf(trip.endDate && trip.endDate > date ? trip.endDate : shift(date, 6)) },
    )
  }

  // Free cancellation: a week ahead, two days ahead, and on the last day.
  for (const [date, list] of group(trip.bookings.filter((b) => b.booked), (b) => b.cancelBy)) {
    const what = names(list.map((b) => b.what))
    out.push(
      { key: `cancel:${date}:-7`, kind: 'cancel', title: `Free cancellation ends ${dayLabel(date)}`, body: what, url: '#Lists/Bookings', urgent: false, at: at(shift(date, -7), 9), until: at(shift(date, -2), 9) },
      { key: `cancel:${date}:-2`, kind: 'cancel', title: 'Free cancellation ends in 2 days', body: `${what}. Keep it or cancel before ${dayLabel(date)}.`, url: '#Lists/Bookings', urgent: true, at: at(shift(date, -2), 9), until: at(date, 9) },
      { key: `cancel:${date}:0`, kind: 'cancel', title: 'Last day to cancel for free', body: what, url: '#Lists/Bookings', urgent: true, at: at(date, 9), until: endOf(date) },
    )
  }

  // Checklist: the day before and the day itself.
  for (const [date, list] of group(trip.checklist.filter((c) => !c.done), (c) => toIsoDate(c.due))) {
    const what = names(list.map((c) => c.task))
    out.push(
      { key: `check:${date}:-1`, kind: 'checklist', title: `Due tomorrow: ${plural(list.length, 'task')}`, body: what, url: '#Lists/Checklist', urgent: false, at: at(shift(date, -1), 9), until: at(date, 9) },
      { key: `check:${date}:0`, kind: 'checklist', title: `Due today: ${plural(list.length, 'task')}`, body: what, url: '#Lists/Checklist', urgent: true, at: at(date, 9), until: endOf(date) },
    )
  }

  // On the trip: tomorrow's plan the evening before, today's in the morning, weather where it matters.
  for (const d of trip.days) {
    if (!d.date) continue
    const items = dayItems(trip, d.day).filter(isActive)
    const timed = items.filter((i) => i.start)
    const first = timed[0] ?? items[0]
    const reading = mainReading(opts.weather, d.date)
    const sky = reading ? `${reading.name}: ${weatherLine(reading, unit)}.` : ''
    const booked = items.filter((i) => i.status === 'Booked' || trip.bookings.some((b) => b.booked && (b.id === i.bookingId || b.itemIds.includes(i.id)))).length
    const firstLine = first ? `First up${first.start ? ` ${whenLabel(first, trip.timeZone)}` : ''}: ${first.plan}.` : 'Nothing planned.'
    const head = `Day ${d.day}${d.title ? `, ${d.title}` : ''}`
    out.push(
      { key: `tomorrow:${d.date}`, kind: 'daily', title: `Tomorrow: ${head}`, body: [firstLine, sky, booked ? `${booked} booked.` : ''].filter(Boolean).join(' '), url: '#Today', urgent: false, at: at(shift(d.date, -1), 19), until: at(d.date, 7, 30) },
      { key: `today:${d.date}`, kind: 'daily', title: `Today: ${head}`, body: [plural(items.length, 'thing') + ' planned.', firstLine, sky].filter(Boolean).join(' '), url: '#Today', urgent: false, at: at(d.date, 7, 30), until: endOf(d.date) },
    )

    // Rough weather on a day with outdoor plans, the evening before, with each plan's Plan B.
    const outdoor = items.filter((i) => i.energy === 'Hard' || i.kind === 'Hike' || i.planB)
    const worst = (opts.weather?.days[d.date] ?? []).map((r) => ({ r, why: rough(r) })).find((x) => x.why)
    if (worst && outdoor.length) {
      const backups = outdoor.filter((i) => i.planB).map((i) => `${i.plan}: Plan B is ${i.planB}`)
      out.push({
        key: `weather:${d.date}:${worst.why}`, kind: 'weather', title: `${worst.why} on Day ${d.day} in ${worst.r.name}`,
        body: [`${look(worst.r).label}, ${temp(worst.r.high, unit)} / ${temp(worst.r.low, unit)}.`, backups.length ? names(backups, 2) + '.' : `Check ${outdoor[0].plan} is still on.`].join(' '),
        url: '#Today', urgent: true, at: at(shift(d.date, -1), 18), until: endOf(d.date),
      })
    }

    // An hour before anything booked or timed that would hurt to miss.
    for (const i of timed) {
      const start = itemStart(trip, i)
      if (start === null) continue
      const b = trip.bookings.find((x) => x.id === i.bookingId || x.itemIds.includes(i.id))
      if (!(i.kind === 'Flight' || i.status === 'Booked' || b?.booked)) continue
      const code = b?.confirmation ? ` Confirmation ${b.confirmation}.` : ''
      out.push({ key: `start:${i.id}`, kind: 'start', title: `In 1 hour: ${i.plan}`, body: `${whenLabel(i, trip.timeZone)}${i.where ? `, ${i.where}` : ''}.${code}`, url: '#Today', urgent: true, at: start - HOUR, until: start + HOUR / 2 })
      if (i.kind === 'Flight') {
        out.push({ key: `flight:${i.id}`, kind: 'start', title: `Flying tomorrow: ${i.plan}`, body: `${dayLabel(localDate(start, i.timeZone || trip.timeZone))}, ${whenLabel(i, trip.timeZone)}. Check in online if your airline allows it.${code}`, url: '#Wallet', urgent: false, at: start - 24 * HOUR, until: start - 3 * HOUR })
      }
    }
  }
  return out
}

/** Showing now: due, not yet stale, most urgent first. */
export function dueAlerts(trip: Trip, opts: AlertOptions): Alert[] {
  return allAlerts(trip, opts)
    .filter((a) => a.at <= opts.now && opts.now < a.until)
    // One reminder per thing: the newest step replaces the older ones.
    .filter((a, _, all) => !all.some((b) => b !== a && sameThing(a, b) && b.at > a.at))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.at - a.at)
}

/** Coming up within the next few days, soonest first. */
export function upcomingAlerts(trip: Trip, opts: AlertOptions, days = 7): Alert[] {
  const seen = new Set<string>()
  return allAlerts(trip, opts)
    .filter((a) => a.at > opts.now && a.at < opts.now + days * 24 * HOUR)
    .sort((a, b) => a.at - b.at)
    .filter((a) => {
      const thing = a.key.split(':').slice(0, 2).join(':')
      if (seen.has(thing)) return false
      seen.add(thing)
      return true
    })
}

const sameThing = (a: Alert, b: Alert) => a.key.split(':').slice(0, 2).join(':') === b.key.split(':').slice(0, 2).join(':')
