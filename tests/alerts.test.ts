import { describe, expect, it } from 'vitest'
import { allAlerts, dueAlerts, upcomingAlerts } from '../shared/alerts'
import { zonedInstant } from '../shared/time'
import type { TripWeather } from '../shared/weather'
import { setCell, trip } from './helpers'

const LA = 'America/Los_Angeles'
const at = (date: string, hhmm: string, zone = LA) => {
  const [h, m] = hhmm.split(':').map(Number)
  return zonedInstant(date, h * 60 + m, zone)
}

describe('booking reminders', () => {
  it('groups bookings due the same day into one reminder at 9 AM on the phone', () => {
    const t = trip()
    expect(dueAlerts(t, { now: at('2027-03-01', '08:59'), zone: LA }).some((a) => a.key === 'book:2027-03-01:0')).toBe(false)
    const due = dueAlerts(t, { now: at('2027-03-01', '09:00'), zone: LA })
    const today = due.find((a) => a.key === 'book:2027-03-01:0')!
    expect(today.title).toBe('2 bookings due today')
    expect(today.body).toBe('Hotel Kyoto Sample, Hakone Ryokan Sample')
    // The three-days-ahead step for the same date gives way to today's.
    expect(due.some((a) => a.key === 'book:2027-03-01:-3')).toBe(false)
  })

  it('stops once it is booked', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
    })
    expect(dueAlerts(t, { now: at('2027-03-01', '10:00'), zone: LA }).some((a) => a.kind === 'book' && a.key.includes('2027-03-01'))).toBe(false)
  })

  it('says who is booking it', () => {
    const now = at('2027-03-01', '10:00')
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0003', 'Started by', 'Sam')
      setCell(raw, 'Bookings', 'bk-0003', 'Started at', new Date(now - 60_000).toISOString())
    })
    expect(dueAlerts(t, { now, zone: LA }).find((a) => a.key === 'book:2027-03-01:0')!.body).toContain('Sam is booking Hotel Kyoto Sample')
  })

  it('warns before free cancellation ends', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0003', 'Cancel by', '2027-04-01')
    })
    const due = dueAlerts(t, { now: at('2027-03-30', '12:00'), zone: LA })
    expect(due.find((a) => a.kind === 'cancel')!.title).toBe('Free cancellation ends in 2 days')
    expect(upcomingAlerts(t, { now: at('2027-03-20', '12:00'), zone: LA }).find((a) => a.kind === 'cancel')!.key).toBe('cancel:2027-04-01:-7')
  })
})

describe('late bookings', () => {
  it('stay in the bell until booked, not just a week', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0001', 'Book by', '2027-02-01'))
    const late = dueAlerts(t, { now: at('2027-03-20', '12:00'), zone: LA }).find((a) => a.key === 'book:2027-02-01:+1')
    expect(late?.title).toMatch(/past due/)
    const booked = trip((raw) => { setCell(raw, 'Bookings', 'bk-0001', 'Book by', '2027-02-01'); setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE') })
    expect(dueAlerts(booked, { now: at('2027-03-20', '12:00'), zone: LA }).some((a) => a.key === 'book:2027-02-01:+1')).toBe(false)
  })
})

describe('on the trip', () => {
  const TOKYO = 'Asia/Tokyo'
  it('sends tomorrow the evening before and today in the morning', () => {
    const t = trip()
    const evening = dueAlerts(t, { now: at('2027-04-11', '19:05', TOKYO), zone: TOKYO })
    const tomorrow = evening.find((a) => a.key === 'tomorrow:2027-04-12')!
    expect(tomorrow.title).toBe('Tomorrow: Day 2, Temples and tofu')
    expect(tomorrow.body).toContain('First up 8:00 to 11:00 AM: Fushimi Inari to the summit.')
    expect(dueAlerts(t, { now: at('2027-04-12', '07:31', TOKYO), zone: TOKYO }).some((a) => a.key === 'today:2027-04-12')).toBe(true)
  })

  it('reminds an hour before something booked, with its confirmation', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', 'TEA42')
    })
    const a = dueAlerts(t, { now: at('2027-04-12', '12:05', TOKYO), zone: TOKYO }).find((x) => x.key === 'start:it-0005')!
    expect(a.title).toBe('In 1 hour: Tea ceremony in Gion')
    expect(a.body).toContain('Confirmation TEA42.')
  })

  it('reminds the day before a flight, in the flight\'s own time zone', () => {
    const t = trip()
    const a = allAlerts(t, { now: 0, zone: LA }).find((x) => x.key === 'flight:it-0001')!
    expect(a.at).toBe(at('2027-04-09', '22:30'))
  })

  it('warns about rough weather on an outdoor day, with the Plan B', () => {
    const weather: TripWeather = {
      tripId: 'sample', fetchedAt: '2027-04-11T00:00:00Z', typicalYears: '',
      days: { '2027-04-12': [{ date: '2027-04-12', name: 'Kyoto', kind: 'forecast', code: 63, high: 14, low: 8, rainChance: 90, rainMm: 20, wind: 20, gusts: 30, sunrise: '', sunset: '', uv: null }] },
    }
    const t = trip()
    const a = dueAlerts(t, { now: at('2027-04-11', '18:30', TOKYO), zone: TOKYO, weather, unit: 'C' }).find((x) => x.kind === 'weather')!
    expect(a.title).toBe('Rain likely (90%, 20 mm) on Day 2 in Kyoto')
    expect(a.body).toContain('Tea ceremony in Gion: Plan B is Walk the Philosopher Path')
  })
})
