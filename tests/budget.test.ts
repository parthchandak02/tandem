import { describe, expect, it } from 'vitest'
import { computeBudget, itemCost, nights, spent, stayCost } from '../shared/budget'
import { trip, setCell } from './helpers'
import { fmt, money, moneyLine } from '../shared/money'

describe('what one plan or stay costs', () => {
  it('uses the total when set, else multiplies per-person by who is travelling', () => {
    const t = trip()
    const tea = t.items.find((i) => i.id === 'it-0005')!
    expect(tea.costTotal).toBe(12000)
    expect(itemCost(t, tea)).toBe(12000)
    expect(itemCost(t, { ...tea, costTotal: null, costPerPerson: 5000 })).toBe(10000)
    expect(itemCost(t, { ...tea, costTotal: null, costPerPerson: null })).toBe(0)
  })

  it('counts nights from check-in to check-out, and prices a stay from total or per night', () => {
    const stay = trip().stays.find((s) => s.id === 'st-0001')!
    expect(nights(stay)).toBe(2)
    expect(stayCost(stay)).toBe(50000)
    expect(stayCost({ ...stay, total: null })).toBe(50000) // 25000 * 2
    expect(stayCost({ ...stay, total: null, pricePerNight: null })).toBe(0)
    expect(nights({ ...stay, checkIn: '', checkOut: '2027-04-13' })).toBe(0)
  })

  it('does not invent a negative night count when check-out is before check-in', () => {
    // A swapped or mistyped pair used to make nights() negative, so price-per-night
    // stays undercounted the budget and Wallet showed "-2 nights".
    const stay = trip().stays.find((s) => s.id === 'st-0001')!
    const swapped = { ...stay, checkIn: '2027-04-13', checkOut: '2027-04-11', total: null }
    expect(nights(swapped)).toBe(0)
    expect(stayCost(swapped)).toBe(0)
    const t = trip((r) => {
      setCell(r, 'Stays', 'st-0001', 'Check-in', '2027-04-13')
      setCell(r, 'Stays', 'st-0001', 'Check-out', '2027-04-11')
      setCell(r, 'Stays', 'st-0001', 'Total', '')
      setCell(r, 'Stays', 'st-0001', 'Price per night', '25000')
    })
    // Only the Hakone pick (60000) remains; the Kyoto pick must not subtract 50000.
    expect(computeBudget(t).lines.find((x) => x.label === 'Stays')?.local).toBe(60000)
  })
})

describe('budget', () => {
  it('adds items, picks, standalone bookings and planned extras, without double counting', () => {
    const b = computeBudget(trip())
    const line = (l: string) => b.lines.find((x) => x.label === l)?.local
    expect(line('Flights, activities and car')).toBe(212000) // 200000 + 12000
    expect(line('Stays')).toBe(110000) // Picks only, Backup Inn excluded
    expect(line('Other bookings')).toBe(30000) // Rail passes only; flight and stays are carried elsewhere
    expect(line('Food')).toBe(40000)
    expect(b.total.local).toBe(392000)
    expect(b.total.home).toBe(2744) // 392000 * 0.007
  })

  it('changing the Pick changes the budget', () => {
    const t = trip((r) => {
      setCell(r, 'Stays', 'st-0001', 'Pick', 'Backup')
      setCell(r, 'Stays', 'st-0002', 'Pick', 'Pick')
    })
    expect(computeBudget(t).lines.find((x) => x.label === 'Stays')?.local).toBe(100000)
  })

  it('counts only booked rows as committed', () => {
    const t = trip((r) => setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE'))
    expect(computeBudget(t).committed.local).toBe(12000)
  })

  it('includes bookings linked to unpriced items and excludes optional items from total', () => {
    const t = trip((r) => {
      // Price entered on the booking row only, not duplicated on the itinerary row.
      setCell(r, 'Itinerary', 'it-0005', 'Cost total', '')
      setCell(r, 'Itinerary', 'it-0005', 'Cost per person', '')
      // An optional plan should not inflate the planned budget total.
      setCell(r, 'Itinerary', 'it-0006', 'Cost total', '5000')
    })
    const b = computeBudget(t)
    expect(b.lines.find((x) => x.label === 'Other bookings')?.local).toBe(42000)
    expect(b.optional.local).toBe(5000)
    expect(b.total.local).toBe(392000)
  })

  it('includes a booking cost when its picked stay has no price on the stay row', () => {
    const t = trip((r) => {
      setCell(r, 'Stays', 'st-0001', 'Total', '')
      setCell(r, 'Stays', 'st-0001', 'Price per night', '')
      setCell(r, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
    })
    const b = computeBudget(t)
    expect(b.lines.find((x) => x.label === 'Stays')?.local).toBe(60000)
    expect(b.lines.find((x) => x.label === 'Other bookings')?.local).toBe(80000)
    expect(b.total.local).toBe(392000)
    expect(b.total.home).toBe(2744)
  })

  it('totals expenses in both currencies', () => {
    const s = spent(trip())
    expect(s.total.local).toBe(3000)
    expect(s.total.home).toBeCloseTo(21)
  })
})

describe('showing amounts', () => {
  it('puts the home currency first and the local amount after', () => {
    const t = trip()
    const shown = money(t, 1000, t.localCurrency)
    expect(shown.main).toBe(fmt(1000 * t.fxRate, t.homeCurrency))
    expect(shown.sub).toBe(fmt(1000, t.localCurrency))
  })
  it('shows a home-currency amount with its local equivalent', () => {
    const t = trip()
    expect(money(t, 100, t.homeCurrency)).toEqual({ main: fmt(100, t.homeCurrency), sub: fmt(100 / t.fxRate, t.localCurrency) })
  })
  it('still shows a currency the browser does not know', () => expect(fmt(5, 'ZZZ')).toContain('5'))

  it('shows a budget line in home currency, with local underneath when they differ', () => {
    const t = trip()
    const line = { label: 'Stays', local: 110000, home: 770 }
    expect(moneyLine(t, line)).toEqual({ main: fmt(770, t.homeCurrency), sub: fmt(110000, t.localCurrency) })
    const same = { ...t, localCurrency: t.homeCurrency }
    expect(moneyLine(same, line).sub).toBe('')
  })
})
