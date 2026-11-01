import { describe, expect, it } from 'vitest'
import { computeBudget, spent } from '../shared/budget'
import { trip, setCell } from './helpers'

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

  it('totals expenses in both currencies', () => {
    const s = spent(trip())
    expect(s.total.local).toBe(3000)
    expect(s.total.home).toBeCloseTo(21)
  })
})
