import { describe, expect, it } from 'vitest'
import { settle } from '../shared/budget'
import { decide, mergeList, type SetChange } from '../shared/changes'
import { choosePick, stayChoices } from '../shared/decide'
import { passes } from '../shared/wallet'
import { addRow, setCell, trip } from './helpers'

const names = trip().travellers
const [a, b] = names
const plan = () => trip().stays.find((s) => s.pick === 'Pick')!
const stays = () => trip().stays.filter((s) => s.base === plan().base)
const addOption = (raw: Parameters<typeof addRow>[0]) => {
  const p = plan()
  addRow(raw, 'Stays', { ID: 'st-new', Base: p.base, 'Check-in': p.checkIn, 'Check-out': p.checkOut, Place: 'The Other Inn', Pick: 'Backup', Total: '500', Currency: p.currency, Link: 'https://inn.example' })
}

describe('votes', () => {
  it('combines two people voting at once', () => {
    expect(mergeList(`${b}`, '', `${a}`)).toBe(`${b}, ${a}`)
  })
  it('removes only your own vote', () => {
    expect(mergeList(`${a}, ${b}`, `${a}`, '')).toBe(b)
  })
  it('never conflicts', () => {
    const change: SetChange = { op: 'set', id: 'c', tripId: 't', tab: 'Stays', rowId: 's', column: 'Votes', newValue: a, oldValue: '', at: '' }
    expect(decide(change, b)).toEqual({ status: 'applied', write: true, value: `${b}, ${a}` })
  })
})

describe('stay choices', () => {
  const stateFor = (votes: Record<string, string>, who = a) => {
    const t = trip((raw) => {
      addOption(raw)
      for (const [id, value] of Object.entries(votes)) setCell(raw, 'Stays', id, 'Votes', value)
    })
    return stayChoices(t, who).find((c) => c.base === plan().base)!
  }
  it('asks for your vote first', () => expect(stateFor({}).state).toBe('yours'))
  it('waits for the other person', () => expect(stateFor({ [plan().id]: a }).state).toBe('waiting'))
  it('notices a split', () => expect(stateFor({ [plan().id]: a, 'st-new': b }).state).toBe('split'))
  it('agrees on the plan', () => expect(stateFor({ [plan().id]: `${a}, ${b}` }).state).toBe('agreed'))
  it('offers a change when you agree on something else', () => {
    const c = stateFor({ 'st-new': `${a}, ${b}` })
    expect(c.state).toBe('adopt')
    expect(c.agreed?.id).toBe('st-new')
  })
  it('leads with the stay in the plan', () => expect(stateFor({}).options[0].pick).toBe('Pick'))
})

describe('choosing a stay', () => {
  it('moves the nights and the booking with it', () => {
    const t = trip((raw) => {
      addOption(raw)
      setCell(raw, 'Stays', plan().id, 'Booking ID', 'bk-1')
    })
    const stay = t.stays.find((s) => s.id === 'st-new')!
    const old = plan().id
    const edits = choosePick(t, stay)
    expect(edits).toContainEqual({ tab: 'Stays', rowId: 'st-new', column: 'Pick', value: 'Pick' })
    expect(edits).toContainEqual({ tab: 'Stays', rowId: old, column: 'Pick', value: 'Backup' })
    expect(edits).toContainEqual({ tab: 'Stays', rowId: 'st-new', column: 'Booking ID', value: 'bk-1' })
    expect(edits).toContainEqual({ tab: 'Bookings', rowId: 'bk-1', column: 'What', value: 'The Other Inn' })
    expect(edits).toContainEqual({ tab: 'Bookings', rowId: 'bk-1', column: 'Cost total', value: '500' })
    for (const d of t.days.filter((x) => x.nightAt === old)) expect(edits).toContainEqual({ tab: 'Days', rowId: d.id, column: 'Night at', value: 'st-new' })
  })
  it('does nothing for the stay already planned', () => {
    expect(choosePick(trip(), plan())).toEqual([])
  })
})

describe('evening up', () => {
  const withSpend = (rows: [string, string, string][]) => trip((raw) => {
    rows.forEach(([who, amount, currency], i) => addRow(raw, 'Expenses', { ID: `ex-t${i}`, Date: '2027-04-11', Description: 'Dinner', Category: 'Food', Amount: amount, Currency: currency, 'Paid by': who }))
  })
  const before = () => settle(trip()).paid
  it('splits the gap equally', () => {
    const start = before()
    const t = withSpend([[a, '1000', trip().localCurrency]])
    const end = settle(t)
    expect(end.paid.find((p) => p.name === a)!.local - start.find((p) => p.name === a)!.local).toBe(1000)
    expect(end.owes?.to).toBe(a)
  })
  it('is even when you paid the same', () => {
    const start = before()
    const gap = start[0].local - start[1].local
    const t = withSpend(gap ? [[start[1].name, String(gap), trip().localCurrency]] : [])
    expect(settle(t).owes).toBeNull()
  })
})

describe('wallet', () => {
  it('lists booked things first, each thing once', () => {
    const all = passes(trip())
    const firstOpen = all.findIndex((p) => !p.booked)
    expect(all.slice(firstOpen).every((p) => !p.booked)).toBe(true)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
  })
  it('shows a stay once, not again as its booking', () => {
    const t = trip()
    const stay = t.stays.find((s) => s.pick === 'Pick' && s.bookingId)
    if (stay) expect(passes(t).some((p) => p.id === stay.bookingId)).toBe(false)
  })
})
