import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApi } from '../server/app'
import { Store } from '../server/store'
import type { SetChange } from '../shared/changes'
import { doc } from './helpers'

let dir: string
let store: Store
const AT = '2027-01-05T10:00:00Z'

const set = (over: Partial<SetChange>): SetChange => ({
  op: 'set', id: 'c1', tripId: 'sample', tab: 'Itinerary', rowId: 'it-0005', column: 'Start',
  newValue: '14:00', oldValue: '13:00', at: AT, ...over,
})
const cell = (id: string, column: string) =>
  store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === id)![column]

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-'))
  store = new Store(path.join(dir, 't.sqlite'))
  const d = doc()
  store.putTrip('sample', d.settings, d.tabs, AT)
})
afterEach(() => {
  store.close()
  fs.rmSync(dir, { recursive: true })
})

describe('store', () => {
  it('round-trips a trip in sheet order', () => {
    const d = store.getDoc('sample', AT)!
    expect(d.tabs.Itinerary).toHaveLength(9)
    expect(d.tabs.Itinerary[0].ID).toBe('it-0001')
    expect(d.settings['time zone']).toBe('Asia/Tokyo')
    expect(store.listTrips()[0]).toMatchObject({ id: 'sample', startDate: '2027-04-10' })
  })

  it('applies an edit, stamps who, and bumps the version', () => {
    const before = store.version('sample')!
    const out = store.applyChanges('sample', 'Richa', [set({})])!
    expect(out.results[0].status).toBe('applied')
    expect(cell('it-0005', 'Start')).toBe('14:00')
    expect(cell('it-0005', 'Updated by')).toBe('Richa')
    expect(out.version).toBe(before + 1)
  })

  it('two people editing different fields of one item both land', () => {
    store.applyChanges('sample', 'Parth', [set({ id: 'a' })])
    const out = store.applyChanges('sample', 'Richa', [set({ id: 'b', column: 'Notes', oldValue: 'Wear socks.', newValue: 'Bring socks.' })])!
    expect(out.results[0].status).toBe('applied')
    expect(cell('it-0005', 'Start')).toBe('14:00')
    expect(cell('it-0005', 'Notes')).toBe('Bring socks.')
  })

  it('the second edit of the same field gets a conflict naming the first person', () => {
    store.applyChanges('sample', 'Richa', [set({ id: 'a' })])
    const out = store.applyChanges('sample', 'Parth', [set({ id: 'b', newValue: '15:00' })])!
    expect(out.results[0]).toEqual({ id: 'b', status: 'conflict', current: '14:00', by: 'Richa' })
    expect(cell('it-0005', 'Start')).toBe('14:00')
  })

  it('a retried batch does not bump the version or conflict', () => {
    store.applyChanges('sample', 'Parth', [set({})])
    const v = store.version('sample')
    const out = store.applyChanges('sample', 'Parth', [set({})])!
    expect(out.results[0].status).toBe('applied')
    expect(out.version).toBe(v)
  })

  it('queued edits to one cell apply in order', () => {
    const out = store.applyChanges('sample', 'Parth', [set({ id: 'a' }), set({ id: 'b', oldValue: '14:00', newValue: '14:30' })])!
    expect(out.results.map((r) => r.status)).toEqual(['applied', 'applied'])
    expect(cell('it-0005', 'Start')).toBe('14:30')
  })

  it('an offline add lands once, even if the phone retries', () => {
    const add = { op: 'add' as const, id: 'a', tripId: 'sample', tab: 'Expenses' as const, rowId: 'ex-abc123', row: { Description: 'Tea', Amount: '500' }, at: AT }
    store.applyChanges('sample', 'Parth', [add])
    store.applyChanges('sample', 'Parth', [add])
    const rows = store.getDoc('sample', AT)!.tabs.Expenses
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({ ID: 'ex-abc123', Description: 'Tea', 'Updated by': 'Parth' })
  })

  it('reports an edit to a row that no longer exists', () => {
    expect(store.applyChanges('sample', 'Parth', [set({ rowId: 'it-9999' })])!.results[0].status).toBe('missing')
  })
})

describe('api', () => {
  const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

  it('serves a version tag and 304s when nothing changed', async () => {
    const api = createApi(store)
    const first = await api.request('/trips/sample')
    expect(first.status).toBe(200)
    const etag = first.headers.get('etag')!
    expect((await api.request('/trips/sample', { headers: { 'If-None-Match': etag } })).status).toBe(304)
    await api.request('/trips/sample/changes', json({ who: 'Parth', changes: [set({})] }))
    expect((await api.request('/trips/sample', { headers: { 'If-None-Match': etag } })).status).toBe(200)
  })

  it('rejects junk and unknown trips', async () => {
    const api = createApi(store)
    expect((await api.request('/trips/nope')).status).toBe(404)
    expect((await api.request('/trips/sample/changes', json({ who: 'Parth', changes: [{ op: 'drop' }] }))).status).toBe(400)
    expect((await api.request('/trips/sample/changes', json({ changes: [] }))).status).toBe(400)
  })
})
