// Every address Tandem has ever used, in reminders, alerts and saved links, still lands somewhere.
import { describe, expect, it } from 'vitest'
import { parseRoute } from '../web/lib/routes'

const at = (hash: string) => parseRoute(hash, 'Plan')

describe('addresses', () => {
  it('opens the four places and the map', () => {
    expect(at('').tab).toBe('Plan')
    expect(at('#Map').tab).toBe('Map')
    expect(at('#Bookings')).toMatchObject({ tab: 'Bookings', booked: false })
    expect(at('#Bookings/Booked/bk-1')).toMatchObject({ tab: 'Bookings', booked: true, id: 'bk-1' })
    expect(at('#Lists')).toMatchObject({ tab: 'Lists', list: 'Checklist' })
    expect(at('#Money').tab).toBe('Money')
  })

  it('keeps the older ones working', () => {
    expect(at('#Today').tab).toBe('Map')
    expect(at('#Wallet')).toMatchObject({ tab: 'Bookings', booked: true })
    expect(at('#Lists/Docs')).toMatchObject({ tab: 'Bookings', booked: true })
    expect(at('#Lists/Bookings')).toMatchObject({ tab: 'Bookings', booked: false })
    expect(at('#Lists/Flights')).toMatchObject({ tab: 'Bookings', id: 'Flights' })
    expect(at('#Lists/Stays/st-1')).toMatchObject({ tab: 'Bookings', id: 'st-1' })
    expect(at('#Lists/Ideas')).toMatchObject({ tab: 'Lists', list: 'Checklist' })
    expect(at('#Wear')).toMatchObject({ tab: 'Lists', list: 'Clothes' })
    expect(at('#Wear/Packing')).toMatchObject({ tab: 'Lists', list: 'Packing' })
  })
})
