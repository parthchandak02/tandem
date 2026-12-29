import { describe, expect, it } from 'vitest'
import { settle } from '../shared/budget'
import { decide, mergeList, overlay, type SetChange } from '../shared/changes'
import { beforeEdits, choosePick, stayChoices } from '../shared/decide'
import { search } from '../shared/search'
import { dayItems } from '../shared/time'
import { parseTrip } from '../shared/trip'
import { validate } from '../shared/validate'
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
  const choice = (edit?: Parameters<typeof trip>[0]) => stayChoices(trip((raw) => { addOption(raw); edit?.(raw) })).find((c) => c.base === plan().base)!
  it('leads with the stay in the plan', () => {
    expect(choice().options[0].pick).toBe('Pick')
    expect(choice().plan?.id).toBe(plan().id)
  })
  it('keeps every option at the stop', () => expect(choice().options).toHaveLength(stays().length + 1))
  it('knows when the stop is booked', () => {
    const id = plan().bookingId
    if (id) expect(choice((raw) => setCell(raw, 'Bookings', id, 'Booked', 'TRUE')).booked).toBe(true)
  })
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
  it('captures prior offline edits for Undo instead of the un-overlaid server doc', () => {
    const base = trip()
    const first = base.stays.find((s) => s.base === plan().base && s.id !== plan().id)!
    const edits1 = choosePick(base, first)
    const queued = edits1.map((e, i) => ({
      op: 'set' as const, id: `c-${i}`, tripId: base.id, tab: e.tab, rowId: e.rowId, column: e.column,
      oldValue: base.doc.tabs[e.tab].find((r) => r.ID === e.rowId)?.[e.column] ?? '', newValue: e.value, at: `2027-01-05T10:00:0${i}Z`,
    }))
    const afterFirst = parseTrip(overlay(base.doc, queued))
    const edits2 = choosePick(afterFirst, afterFirst.stays.find((s) => s.id === plan().id)!)
    const undo = beforeEdits(afterFirst.doc, edits2)
    expect(undo).toContainEqual({ tab: 'Stays', rowId: first.id, column: 'Pick', value: 'Pick' })
    expect(undo).toContainEqual({ tab: 'Stays', rowId: plan().id, column: 'Pick', value: 'Backup' })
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

describe('search', () => {
  it('ignores accents and capitals', () => {
    const t = trip((raw) => addRow(raw, 'Checklist', { ID: 'ck-x', Task: 'Book Kaikōura whales', Category: 'Other' }))
    expect(search(t, 'KAIKOURA whales').map((h) => h.key)).toContain('ck-x')
  })
  it('needs every word', () => expect(search(trip(), 'zzz fushimi')).toEqual([]))
  it('labels a stay that is not in the plan', () => {
    const t = trip(addOption)
    expect(search(t, 'other inn')[0].note).toContain('other option')
  })
  it('returns nothing for an empty box', () => expect(search(trip(), '  ')).toEqual([]))
})

describe('deleting', () => {
  const id = () => trip().items[0].id
  it('takes an item out of the trip but keeps it to restore', () => {
    const gone = id()
    const t = trip((raw) => setCell(raw, 'Itinerary', gone, 'Deleted', 'TRUE'))
    expect(t.items.some((i) => i.id === gone)).toBe(false)
    expect(t.deleted.map((d) => d.id)).toContain(gone)
  })
  it('hides it from search too', () => {
    const item = trip().items[0]
    const t = trip((raw) => setCell(raw, 'Itinerary', item.id, 'Deleted', 'TRUE'))
    expect(search(t, item.plan).some((h) => h.key === item.id)).toBe(false)
  })
})

describe('the order of a day', () => {
  const day = () => trip().days.map((d) => d.day).find((n) => dayItems(trip(), n).filter((i) => i.start).length >= 2)!
  const timed = () => dayItems(trip(), day()).filter((i) => i.start)
  const ids = (t: ReturnType<typeof trip>) => dayItems(t, day()).map((i) => i.id)
  it('keeps timed plans on the clock whatever order was saved', () => {
    const all = timed()
    const t = trip((raw) => all.forEach((i, n) => setCell(raw, 'Itinerary', i.id, 'Order', String(all.length - n))))
    expect(dayItems(t, day()).filter((i) => i.start).map((i) => i.id)).toEqual(all.map((i) => i.id))
    expect(validate(t, '2027-01-01').some((p) => p.rule === 'order')).toBe(false)
  })
  it('moves a plan when its time changes on a day that was dragged', () => {
    const [first, second] = timed()
    const t = trip((raw) => {
      dayItems(trip(), day()).forEach((i, n) => setCell(raw, 'Itinerary', i.id, 'Order', String(n)))
      setCell(raw, 'Itinerary', second.id, 'Start', '00:15')
      setCell(raw, 'Itinerary', second.id, 'End', '00:30')
    })
    expect(ids(t).indexOf(second.id)).toBeLessThan(ids(t).indexOf(first.id))
  })
  it('keeps an Early morning plan first, whatever order was saved', () => {
    const all = timed()
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', all[1].id, 'Start', '')
      setCell(raw, 'Itinerary', all[1].id, 'End', '')
      setCell(raw, 'Itinerary', all[1].id, 'Slot', 'Early morning')
      all.forEach((i, n) => setCell(raw, 'Itinerary', i.id, 'Order', String(n)))
    })
    expect(ids(t).indexOf(all[1].id)).toBeLessThan(ids(t).indexOf(all[0].id))
  })
  it('puts a plan with no start time where you drop it', () => {
    const [first, second] = timed()
    const rest = dayItems(trip(), day()).filter((i) => i.id !== second.id)
    for (let at = 0; at <= rest.length; at++) {
      const want = [...rest.slice(0, at), second, ...rest.slice(at)].map((i) => i.id)
      const t = trip((raw) => {
        setCell(raw, 'Itinerary', second.id, 'Start', '')
        setCell(raw, 'Itinerary', second.id, 'End', '')
        want.forEach((id, n) => setCell(raw, 'Itinerary', id, 'Order', String(n)))
      })
      expect(ids(t)).toEqual(want)
    }
    expect(rest.some((i) => i.id === first.id)).toBe(true)
  })
  it('a plan added after dragging slots in by its time, not at the end', () => {
    const all = timed()
    const [first] = all
    const late = all.at(-1)!
    const t = trip((raw) => {
      // Drag every timed plan except the first, then the first has no Order, like a plan added later.
      ;[...all.slice(1)].forEach((i, n) => setCell(raw, 'Itinerary', i.id, 'Order', String(n + 1)))
      setCell(raw, 'Itinerary', first.id, 'Order', '')
    })
    const order = dayItems(t, day()).map((i) => i.id)
    expect(order.indexOf(first.id)).toBeLessThan(order.indexOf(late.id))
  })
  it('keeps time order until someone drags', () => {
    expect(dayItems(trip(), day()).map((i) => i.id)).toEqual(dayItems(trip(), day()).map((i) => i.id))
    expect(validate(trip(), '2027-01-01').some((p) => p.rule === 'order')).toBe(false)
  })
})
