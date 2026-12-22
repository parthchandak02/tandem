import { describe, expect, it } from 'vitest'
import { groupFor, ownerOf, packGroups, packItems, packRow, SHARED } from '../shared/packing'
import { trip } from './helpers'

const add = (rows: Record<string, string>[]) => trip((raw) => {
  // Only the first packing row of the sample stays, so each test counts its own.
  const [head, ...rest] = raw.Checklist!
  raw.Checklist = [head, ...rest.slice(0, 2)]
  rows.forEach((r, i) => raw.Checklist!.push(head.map((c: string) => ({ ID: `ck-p${i}`, Category: 'Packing', ...r })[c] ?? '')))
})

describe('the packing list', () => {
  it('sorts things into bags, with anything unnamed shared', () => {
    const t = add([{ Task: 'Tees', For: 'Sam', Count: '5' }, { Task: 'Tripod', For: 'Someone else' }])
    expect(packItems(t).map((c) => [c.task, c.count, ownerOf(t, c)])).toEqual([['Slip-on shoes', 1, SHARED], ['Tees', 5, 'Sam'], ['Tripod', 1, SHARED]])
  })

  it('groups like a suitcase, counts things, and keeps a group of its own last', () => {
    const t = add([
      { Task: 'Kite', For: 'Sam', Group: 'Toys' }, { Task: 'Trail runners', For: 'Sam' },
      { Task: 'Tees', For: 'Sam', Count: '5', Group: 'Warm days' }, { Task: 'Shorts', For: 'Sam', Count: '2', Group: 'Warm days' },
    ])
    const g = packGroups(t, packItems(t).filter((c) => ownerOf(t, c) === 'Sam'))
    expect(g.map((x) => [x.label, x.total])).toEqual([['Warm days', 7], ['Shoes', 1], ['Toys', 1]])
  })

  it('a new thing lands in the right bag and group', () => {
    expect(packRow('Rain jacket', 'Sam')).toMatchObject({ Category: 'Packing', For: 'Sam', Group: 'Cold and mountain', Count: '1' })
    expect(packRow('Power bank', SHARED)).toMatchObject({ For: '', Group: 'Gear' })
    expect(groupFor('Swimwear', 'Sam')).toBe('Water')
  })
})
