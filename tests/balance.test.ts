import { describe, expect, it } from 'vitest'
import { dayBalance, hours, mealOf, mixOf, tripBalance } from '../shared/balance'
import { setCell, trip } from './helpers'

describe('trip balance', () => {
  it('guesses a mix from the kind, and a set mix wins', () => {
    const t = trip((r) => setCell(r, 'Itinerary', 'it-0005', 'Mix', 'Relax'))
    const item = (id: string) => t.items.find((i) => i.id === id)!
    expect(mixOf(item('it-0001'))).toBe('Travel')
    expect(mixOf(item('it-0003'))).toBeNull()
    expect(mixOf(item('it-0005'))).toBe('Relax')
  })
  it('adds up hours per mix for a day', () => {
    const t = trip()
    const day2 = dayBalance(t, t.days.find((d) => d.day === 2)!)
    // Fushimi Inari 8 to 11, tea ceremony 1 to 3, and the untimed evening stroll.
    expect(day2.minutes.Adventure + day2.minutes.Explore).toBe(5 * 60)
    expect(tripBalance(t)).toHaveLength(t.days.length)
  })
  it('finds lunch and dinner from meal plans, and included meals from the day', () => {
    const t = trip((r) => setCell(r, 'Days', 'dy-0002', 'Lunch', 'Included on the temple tour'))
    expect(mealOf(t.items.find((i) => i.id === 'it-0003')!)).toBe('Dinner')
    const day1 = dayBalance(t, t.days.find((d) => d.day === 1)!)
    expect(day1.dinner).toBe('planned')
    expect(day1.lunch).toBe('open')
    const day2 = dayBalance(t, t.days.find((d) => d.day === 2)!)
    expect(day2.lunch).toBe('included')
    expect(day2.lunchNote).toBe('Included on the temple tour')
  })
  it('reads the slot from the plan alone: its name, then its start, then its slot', () => {
    const meal = (cells: Record<string, string>) =>
      trip((r) => {
        setCell(r, 'Itinerary', 'it-0006', 'Kind', 'Meal')
        for (const [column, value] of Object.entries(cells)) setCell(r, 'Itinerary', 'it-0006', column, value)
      }).items.find((i) => i.id === 'it-0006')!
    expect(mealOf(meal({ Plan: 'Soba supper', Start: '12:00' }))).toBe('Dinner')
    expect(mealOf(meal({ Plan: 'Riverside stroll', Start: '12:00' }))).toBe('Lunch')
    expect(mealOf(meal({ Plan: 'Riverside stroll', Start: '18:30' }))).toBe('Dinner')
    expect(mealOf(meal({ Plan: 'Riverside stroll' }))).toBe('Dinner')
    expect(mealOf(meal({ Plan: 'Riverside stroll', Kind: 'Free time' }))).toBeNull()
  })
  it('rounds hours to the nearest half', () => {
    expect(hours(135)).toBe('2.5h')
    expect(hours(60)).toBe('1h')
  })
})

describe('meal count', () => {
  it('counts every meal plan, and included meals no plan covers', () => {
    const t = trip((r) => {
      setCell(r, 'Itinerary', 'it-0006', 'Kind', 'Meal')
      setCell(r, 'Itinerary', 'it-0006', 'Status', 'No booking')
      setCell(r, 'Itinerary', 'it-0006', 'Plan', 'Udon lunch')
      setCell(r, 'Itinerary', 'it-0006', 'Start', '12:00')
    })
    const day = t.days.find((d) => d.day === 2)!
    expect(dayBalance(t, day).meals).toBe(1)
    const withNote = { ...day, dinner: 'Kaiseki at the ryokan' }
    expect(dayBalance(t, withNote).meals).toBe(2)
    // A lunch note doesn't count twice when a lunch is already planned.
    expect(dayBalance(t, { ...withNote, lunch: 'Bento' }).meals).toBe(2)
  })
})
