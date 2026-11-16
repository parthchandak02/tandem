import { describe, expect, it } from 'vitest'
import { CHECKLIST_CATEGORIES, checklistCategories } from '../shared/checklist'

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
