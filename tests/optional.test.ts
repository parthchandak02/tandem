import { describe, expect, test } from 'vitest'
import { dayItems, isActive, optionalItems, plannedStatus, sheetItems, todayView } from '../shared/time'
import { setCell, trip } from './helpers'

const optional = (id: string) => trip((raw) => setCell(raw, 'Itinerary', id, 'Status', 'Optional'))

describe('optional plans', () => {
  test("leave the timeline for the day's optional list", () => {
    const t = optional('it-0006')
    expect(dayItems(t, 2).map((i) => i.id)).not.toContain('it-0006')
    expect(optionalItems(t, 2).map((i) => i.id)).toEqual(['it-0006'])
  })

  test('are not active, so next up and reminders skip them', () => {
    const t = optional('it-0006')
    expect(isActive(t.items.find((i) => i.id === 'it-0006')!)).toBe(false)
    const day2 = '2027-04-12T00:00:00Z'
    expect([todayView(t, Date.parse(day2)).next?.id, ...todayView(t, Date.parse(day2)).rest.map((i) => i.id)]).not.toContain('it-0006')
  })

  test('a details sheet pages through the list the plan is in', () => {
    const t = optional('it-0006')
    const item = t.items.find((i) => i.id === 'it-0006')!
    expect(sheetItems(t, item).map((i) => i.id)).toEqual(['it-0006'])
    const planned = t.items.find((i) => i.id === 'it-0004')!
    expect(sheetItems(t, planned).map((i) => i.id)).not.toContain('it-0006')
  })

  test('go onto the timeline as booked, to book or nothing to book', () => {
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0005', 'Status', 'Optional')
      setCell(raw, 'Itinerary', 'it-0006', 'Status', 'Optional')
    })
    expect(plannedStatus(t, t.items.find((i) => i.id === 'it-0005')!)).toBe('To book')
    expect(plannedStatus(t, t.items.find((i) => i.id === 'it-0006')!)).toBe('No booking')
    const booked = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0005', 'Status', 'Optional')
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
    })
    expect(plannedStatus(booked, booked.items.find((i) => i.id === 'it-0005')!)).toBe('Booked')
  })
})
