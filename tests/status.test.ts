import { describe, expect, it } from 'vitest'
import { tripPins } from '../shared/map'
import { bookState, planState } from '../shared/status'
import { addRow, setCell, trip } from './helpers'

const plan = (t: ReturnType<typeof trip>, id: string) => t.items.find((i) => i.id === id)!
const pin = (t: ReturnType<typeof trip>, id: string) => tripPins(t).find((p) => p.place.id === id)

describe('where a plan stands', () => {
  it('reads the plan when nothing booked covers it', () => {
    const t = trip()
    expect(bookState(t, plan(t, 'it-0005'))).toBe('todo')
    expect(bookState(t, plan(t, 'it-0002'))).toBe('free')
    expect(bookState(t, plan(t, 'it-0006'))).toBe('optional')
  })

  it('treats Verify as still to book, and Skip or a blank status as nothing to book', () => {
    const verify = trip((r) => setCell(r, 'Itinerary', 'it-0002', 'Status', 'Verify'))
    const skip = trip((r) => setCell(r, 'Itinerary', 'it-0002', 'Status', 'Skip'))
    const blank = trip((r) => setCell(r, 'Itinerary', 'it-0002', 'Status', ''))
    expect(bookState(verify, plan(verify, 'it-0002'))).toBe('todo')
    expect(bookState(skip, plan(skip, 'it-0002'))).toBe('free')
    expect(bookState(blank, plan(blank, 'it-0002'))).toBe('free')
  })

  it('counts a plan as booked from its own status, with no booking row', () => {
    const t = trip((r) => setCell(r, 'Itinerary', 'it-0002', 'Status', 'Booked'))
    expect(bookState(t, plan(t, 'it-0002'))).toBe('booked')
  })

  it('a ticked booking turns its plans booked without editing each plan', () => {
    const byLink = trip((r) => setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE'))
    const tea = plan(byLink, 'it-0005')
    expect(tea.status).toBe('To book')
    expect(bookState(byLink, tea)).toBe('booked')

    const byList = trip((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Booking ID', '')
      setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
    })
    expect(bookState(byList, plan(byList, 'it-0005'))).toBe('booked')
  })

  it('ignores a booked booking that does not belong to the plan', () => {
    const t = trip((r) => setCell(r, 'Bookings', 'bk-0005', 'Booked', 'TRUE'))
    expect(bookState(t, plan(t, 'it-0002'))).toBe('free')
  })

  it('keeps an optional plan optional until its booking is ticked', () => {
    const open = trip((r) => setCell(r, 'Itinerary', 'it-0006', 'Booking ID', 'bk-0002'))
    expect(bookState(open, plan(open, 'it-0006'))).toBe('optional')
    const ticked = trip((r) => {
      setCell(r, 'Itinerary', 'it-0006', 'Booking ID', 'bk-0002')
      setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
    })
    expect(bookState(ticked, plan(ticked, 'it-0006'))).toBe('booked')
  })

  it('keeps an alternative an alternative even when it says booked', () => {
    const t = trip((r) => addRow(r, 'Itinerary', {
      ID: 'it-alt', Day: 'Day 2', Date: '2027-04-12', Kind: 'Alternative', Plan: 'Rain plan', Status: 'Booked', 'Booking ID': 'bk-0002',
    }))
    const booked = trip((r) => {
      addRow(r, 'Itinerary', {
        ID: 'it-alt', Day: 'Day 2', Date: '2027-04-12', Kind: 'Alternative', Plan: 'Rain plan', Status: 'Booked', 'Booking ID': 'bk-0002',
      })
      setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
    })
    expect(bookState(t, plan(t, 'it-alt'))).toBe('alt')
    expect(bookState(booked, plan(booked, 'it-alt'))).toBe('alt')
  })

  it('done wins on the timeline, and the booking state stays underneath', () => {
    const t = trip((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Done', 'TRUE')
      setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
    })
    const tea = plan(t, 'it-0005')
    expect(planState(t, tea)).toBe('done')
    expect(bookState(t, tea)).toBe('booked')
    const stroll = trip((r) => setCell(r, 'Itinerary', 'it-0006', 'Done', 'TRUE'))
    expect(planState(stroll, plan(stroll, 'it-0006'))).toBe('done')
  })
})

describe('the map uses the same states', () => {
  it('shows the state that most needs attention at one place', () => {
    const open = trip()
    expect(pin(open, 'pl-gion')!.state).toBe('todo')
    const booked = trip((r) => setCell(r, 'Bookings', 'bk-0002', 'Booked', 'TRUE'))
    expect(bookState(booked, plan(booked, 'it-0005'))).toBe('booked')
    expect(pin(booked, 'pl-gion')!.state).toBe('booked')

    const mixed = trip((r) => {
      setCell(r, 'Itinerary', 'it-0004', 'Status', 'Booked')
      addRow(r, 'Itinerary', {
        ID: 'it-more', Day: 'Day 2', Date: '2027-04-12', Kind: 'Activity', Plan: 'Shrine stamp', Status: 'To book', 'Place ID': 'pl-fushimi',
      })
    })
    expect(pin(mixed, 'pl-fushimi')!.state).toBe('todo')
  })

  it('draws an alternative as optional, under anything that still needs a decision', () => {
    const t = trip((r) => {
      addRow(r, 'Places', { ID: 'pl-rain', Name: 'Rain shelter', Lat: '35.1', Lng: '135.7', Kind: 'Sight' })
      addRow(r, 'Itinerary', {
        ID: 'it-alt', Day: 'Day 2', Date: '2027-04-12', Kind: 'Alternative', Plan: 'Rain plan', Status: 'To book', 'Place ID': 'pl-rain',
      })
    })
    expect(bookState(t, plan(t, 'it-alt'))).toBe('alt')
    expect(pin(t, 'pl-rain')!.state).toBe('optional')

    const beside = trip((r) => addRow(r, 'Itinerary', {
      ID: 'it-alt', Day: 'Day 2', Date: '2027-04-12', Kind: 'Alternative', Plan: 'Rain plan', Status: 'To book', 'Place ID': 'pl-fushimi',
    }))
    expect(pin(beside, 'pl-fushimi')!.state).toBe('free')
  })

  it('leaves a skipped plan off the map', () => {
    const t = trip((r) => setCell(r, 'Itinerary', 'it-0004', 'Status', 'Skip'))
    expect(pin(t, 'pl-fushimi')).toBeUndefined()
  })

  it('a stay pin is to book until its booking is ticked', () => {
    const stay = (booked: boolean) => trip((r) => {
      setCell(r, 'Stays', 'st-0001', 'Place ID', 'pl-kix')
      if (booked) setCell(r, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
    })
    const open = pin(stay(false), 'pl-kix')!
    expect(open.stay).toBe(true)
    expect(open.state).toBe('todo')
    expect(pin(stay(true), 'pl-kix')!.state).toBe('booked')

    const unlinked = trip((r) => {
      setCell(r, 'Stays', 'st-0001', 'Place ID', 'pl-kix')
      setCell(r, 'Stays', 'st-0001', 'Booking ID', '')
    })
    expect(pin(unlinked, 'pl-kix')!.state).toBe('todo')
  })
})
