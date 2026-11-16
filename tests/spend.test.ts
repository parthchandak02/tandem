import { describe, expect, it } from 'vitest'
import { computeBudget } from '../shared/budget'
import { byDay, byGroup, costLines, summarise } from '../shared/spend'
import { setCell, trip } from './helpers'

describe('where the money goes', () => {
  it('adds up to the same plan total as the budget', () => {
    const t = trip()
    const { lines } = costLines(t)
    const s = summarise(t, lines, '2027-03-01')
    expect(s.total).toBe(computeBudget(t).total.home)
    expect(s.perPerson).toBe(Math.round(s.total / 2))
  })

  it('matches the budget when a booking carries the price for an item or an optional plan has a cost', () => {
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0005', 'Cost total', '')
      setCell(raw, 'Itinerary', 'it-0005', 'Cost per person', '')
      setCell(raw, 'Itinerary', 'it-0006', 'Cost total', '5000')
    })
    const { lines } = costLines(t)
    const s = summarise(t, lines, '2027-03-01')
    expect(s.total).toBe(computeBudget(t).total.home)
  })

  it('counts the booking price when a picked stay has no stay-level price', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Total', '')
      setCell(raw, 'Stays', 'st-0001', 'Price per night', '')
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0003', 'Cost total', '400')
      setCell(raw, 'Bookings', 'bk-0003', 'Currency', 'USD')
    })
    const { lines, unpriced } = costLines(t)
    expect(unpriced).toEqual([])
    const s = summarise(t, lines, '2027-03-01')
    expect(s.total).toBe(computeBudget(t).total.home)
    expect(s.booked).toBe(400)
    const stays = byGroup(lines).find((g) => g.label === 'Stays')!
    expect(stays.booked).toBe(400)
    expect(byDay(t, lines).find((d) => d.key === 'day-1')!.lines.find((l) => l.group === 'Stays')!.home).toBe(200)

    const free = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Total', '')
      setCell(raw, 'Stays', 'st-0001', 'Price per night', '')
      setCell(raw, 'Bookings', 'bk-0003', 'Cost total', '0')
    })
    expect(costLines(free).unpriced).toEqual([])

    const neither = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Total', '')
      setCell(raw, 'Stays', 'st-0001', 'Price per night', '')
      setCell(raw, 'Bookings', 'bk-0003', 'Cost total', '')
    })
    expect(costLines(neither).unpriced.map((u) => u.label)).toEqual(['Hotel Kyoto Sample'])
  })

  it('groups by kind, splitting booked from still to book', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0003', 'Cancel by', '2027-04-01')
    })
    const groups = byGroup(costLines(t).lines)
    expect(groups.map((g) => g.label)).toEqual(['Flights', 'Stays', 'Activities', 'Food and fuel'])
    const stays = groups.find((g) => g.label === 'Stays')!
    expect(stays.booked).toBe(350) // Hotel Kyoto, 50,000 JPY
    expect(stays.todo).toBe(420) // Hakone Ryokan, 60,000 JPY
    expect(stays.lines.map((l) => l.label)).toEqual(['Hotel Kyoto Sample', 'Hakone Ryokan Sample'])
    expect(groups.find((g) => g.label === 'Food and fuel')!.daily).toBe(280)
    const s = summarise(t, costLines(t).lines, '2027-03-01')
    expect(s.refundable).toBe(350)
    expect(summarise(t, costLines(t).lines, '2027-04-02').refundable).toBe(0)
  })

  it('spreads a stay over its nights for the day view', () => {
    const t = trip()
    const days = byDay(t, costLines(t).lines)
    const day1 = days.find((d) => d.key === 'day-1')!
    const day2 = days.find((d) => d.key === 'day-2')!
    expect(day1.lines.find((l) => l.group === 'Stays')!.home).toBe(175)
    expect(day2.lines.find((l) => l.group === 'Stays')!.home).toBe(175)
    // Rail passes aren't tied to a day.
    expect(days[0].label).toBe('Before the trip')
  })

  it('counts things with no price instead of guessing', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0005', 'Cost total', ''))
    expect(costLines(t).unpriced.map((u) => u.label)).toEqual(['Rail passes'])
  })
})
