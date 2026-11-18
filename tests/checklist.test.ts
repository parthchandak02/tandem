import { describe, expect, it } from 'vitest'
import { CHECKLIST_CATEGORIES, checklistCategories, dueLabel } from '../shared/checklist'
import { dayLabel } from '../shared/time'

describe('checklist categories for a new task', () => {
  it('offers the defaults when the trip has none', () => {
    const categories = checklistCategories([])
    expect(categories).toEqual([...CHECKLIST_CATEGORIES])
    expect(categories[0]).toBe('Documents')
  })

  it('keeps categories the trip already uses and fills in the rest', () => {
    expect(checklistCategories(['Documents', 'Packing'])).toEqual(['Documents', 'Bookings', 'Packing', 'Money'])
    expect(checklistCategories(['Health', 'Health', '  ', 'Packing'])).toEqual(['Documents', 'Bookings', 'Packing', 'Money', 'Health'])
  })

  it('never starts with a blank category', () => {
    const categories = checklistCategories(['', '   '])
    expect(categories[0].length).toBeGreaterThan(0)
    expect(categories.every((c) => c === c.trim() && c.length > 0)).toBe(true)
  })
})

describe('checklist due labels', () => {
  it('shows a sheet-style or ISO date as a short calendar day', () => {
    expect(dueLabel('2027-03-01')).toBe(dayLabel('2027-03-01'))
    expect(dueLabel('24 Jan 2027')).toBe(dayLabel('2027-01-24'))
    expect(dueLabel('January 24, 2027')).toBe(dayLabel('2027-01-24'))
    expect(dueLabel('25/12/2027')).toBe(dayLabel('2027-12-25'))
  })

  it('keeps a short note like Early March, instead of a blank By line', () => {
    // dayLabel alone returns '' for these, which used to render as "By " on the list.
    expect(dayLabel('Early March')).toBe('')
    expect(dueLabel('Early March')).toBe('Early March')
    expect(dueLabel('Early Dec')).toBe('Early Dec')
    expect(dueLabel('')).toBe('')
    expect(dueLabel('   ')).toBe('')
  })
})
