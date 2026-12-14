import { describe, expect, it } from 'vitest'
import { decide, newRowId, overlay, type SetChange } from '../shared/changes'
import { doc } from './helpers'

const set = (over: Partial<SetChange>): SetChange => ({
  op: 'set', id: 'c1', tripId: 'sample', tab: 'Itinerary', rowId: 'it-0005', column: 'Start',
  newValue: '14:00', oldValue: '13:00', at: '2027-01-05T10:00:00Z', ...over,
})

describe('conflict rule', () => {
  it('writes when the cell still holds the old value', () => {
    expect(decide(set({}), '13:00')).toEqual({ status: 'applied', write: true })
    expect(decide(set({}), '1:00 PM')).toEqual({ status: 'applied', write: true })
  })
  it('rejects when someone changed it first', () => {
    expect(decide(set({}), '15:00')).toEqual({ status: 'conflict', write: false })
  })
  it('a retry of the same edit is a no-op, not a conflict', () => {
    expect(decide(set({}), '14:00')).toEqual({ status: 'applied', write: false })
  })
  it('a tick always wins', () => {
    const tick = set({ column: 'Done', newValue: 'TRUE', oldValue: 'FALSE' })
    expect(decide(tick, 'TRUE').status).toBe('applied')
    expect(decide({ ...tick, oldValue: 'TRUE' }, 'FALSE')).toEqual({ status: 'applied', write: true })
  })
  it('an untick loses to a newer tick without a conflict banner', () => {
    expect(decide(set({ column: 'Done', newValue: 'FALSE', oldValue: 'TRUE' }), 'TRUE').status).toBe('applied')
    expect(decide(set({ column: 'Done', newValue: 'FALSE', oldValue: 'FALSE' }), 'TRUE')).toEqual({ status: 'merged', write: false })
  })
})

describe('outbox overlay', () => {
  it('shows queued edits and adds without touching the server doc', () => {
    const d = doc()
    const out = overlay(d, [
      set({}),
      { op: 'add', id: 'c2', tripId: 'sample', tab: 'Expenses', rowId: 'ex-abc123', row: { Description: 'Tea' }, at: '2027-01-05T10:00:00Z' },
    ])
    expect(out.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:00')
    expect(out.tabs.Expenses).toHaveLength(2)
    expect(d.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('13:00')
  })
  it('does not double an added row once the server has it', () => {
    const d = doc()
    const out = overlay(d, [{ op: 'add', id: 'c2', tripId: 'sample', tab: 'Expenses', rowId: 'ex-0001', row: {}, at: '' }])
    expect(out.tabs.Expenses).toHaveLength(1)
  })
  it('applies changes in timestamp order even when given in UUID primary-key order', () => {
    const d = doc()
    const out = overlay(d, [
      // Later edit happens to sort first by primary-key UUID.
      set({ id: '00000000-0000-4000-8000-000000000002', newValue: '14:30', oldValue: '14:00', at: '2027-01-05T10:02:00.000Z' }),
      set({ id: 'f0000000-0000-4000-8000-000000000001', newValue: '14:00', oldValue: '13:00', at: '2027-01-05T10:01:00.000Z' }),
      // Edit on a newly added row sorts before the add by UUID, but happened later.
      set({ id: '00000000-0000-4000-8000-000000000004', tab: 'Expenses', rowId: 'ex-new123', column: 'Deleted', newValue: 'TRUE', oldValue: '', at: '2027-01-05T10:04:00.000Z' }),
      { op: 'add', id: 'f0000000-0000-4000-8000-000000000003', tripId: 'sample', tab: 'Expenses', rowId: 'ex-new123', row: { Description: 'Tea' }, at: '2027-01-05T10:03:00.000Z' },
    ])
    expect(out.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:30')
    expect(out.tabs.Expenses.find((r) => r.ID === 'ex-new123')?.Deleted).toBe('TRUE')
  })
})

describe('offline IDs', () => {
  it('carry the tab prefix and do not collide in a small run', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newRowId('Expenses')))
    expect(ids.size).toBe(500)
    expect([...ids][0]).toMatch(/^ex-[0-9a-z]{6}$/)
  })
})
