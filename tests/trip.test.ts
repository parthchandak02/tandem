// parseTrip is what every screen, budget and check reads. These cover the rules that
// drop a row, pick a currency, or turn a sheet cell into a typed field.
import { describe, expect, it } from 'vitest'
import { buildDoc, type RawValues } from '../shared/doc'
import { parseTrip, toHome } from '../shared/trip'
import { addRow, setCell, trip } from './helpers'

function setting(raw: RawValues, key: string, value: string) {
  const rows = raw.Trip ?? (raw.Trip = [])
  const found = rows.find((r) => (r[0] ?? '').toLowerCase() === key.toLowerCase())
  if (found) found[1] = value
  else rows.push([key, value])
}

describe('reading a trip from the sheet', () => {
  it('fills in defaults when the sheet has almost nothing', () => {
    const t = parseTrip(buildDoc('bare', '', {}, '2027-01-01T00:00:00Z'))
    expect(t).toMatchObject({
      id: 'bare',
      name: 'Untitled trip',
      travellers: [],
      startDate: '',
      endDate: '',
      homeCurrency: 'USD',
      localCurrency: '',
      fxRate: 1,
      timeZone: 'UTC',
      coverPhoto: '',
      plannedExtras: [],
      days: [],
      items: [],
      bookings: [],
      stays: [],
      flights: [],
      expenses: [],
      checklist: [],
      wishlist: [],
      places: [],
      documents: [],
      outfits: [],
      deleted: [],
    })
  })

  it('keeps a blank name, currency and zone, and treats a blank rate as 1', () => {
    const t = trip((raw) => {
      setting(raw, 'Name', '')
      setting(raw, 'Home currency', '')
      setting(raw, 'Time zone', '')
      setting(raw, 'FX rate', 'nope')
      setting(raw, 'Start date', 'April 10, 2027')
    })
    expect(t.name).toBe('')
    expect(t.homeCurrency).toBe('')
    expect(t.timeZone).toBe('')
    expect(t.fxRate).toBe(1)
    expect(t.startDate).toBe('2027-04-10')
  })

  it('splits travellers on commas and the word and', () => {
    expect(trip((raw) => setting(raw, 'Travellers', 'Alex and Sam')).travellers).toEqual(['Alex', 'Sam'])
    expect(trip((raw) => setting(raw, 'Travellers', 'Alex, , Sam and Jordan')).travellers).toEqual(['Alex', 'Sam', 'Jordan'])
    expect(trip((raw) => setting(raw, 'Travellers', '')).travellers).toEqual([])
  })

  it('reads planned extras and turns a blank amount into zero', () => {
    const t = trip((raw) => {
      setting(raw, 'Planned car hire', '1200')
      setting(raw, 'Planned tips', 'nope')
    })
    expect(t.plannedExtras).toEqual([
      { label: 'Food', amount: 40000 },
      { label: 'Car hire', amount: 1200 },
      { label: 'Tips', amount: 0 },
    ])
  })

  it('sorts days by number and leaves a deleted day off the trip', () => {
    const t = trip((raw) => {
      setCell(raw, 'Days', 'dy-0000', 'Day', '9')
      setCell(raw, 'Days', 'dy-0001', 'Day', '12')
      setCell(raw, 'Days', 'dy-0004', 'Deleted', 'yes')
    })
    expect(t.days.map((d) => d.id)).toEqual(['dy-0002', 'dy-0003', 'dy-0000', 'dy-0001'])
    expect(t.days.map((d) => d.day)).toEqual([2, 3, 9, 12])
    expect(t.deleted.some((d) => d.id === 'dy-0004')).toBe(false)
  })

  it('turns sheet dates, times and ticks into typed fields', () => {
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0005', 'Start', '1:30 PM')
      setCell(raw, 'Itinerary', 'it-0005', 'End', '3 PM')
      setCell(raw, 'Itinerary', 'it-0005', 'Done', 'x')
      setCell(raw, 'Itinerary', 'it-0005', 'Order', '2')
      setCell(raw, 'Bookings', 'bk-0002', 'Book by', 'March 15, 2027')
      setCell(raw, 'Bookings', 'bk-0002', 'Cancel by', '15 Mar 2027')
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'yes')
      setCell(raw, 'Stays', 'st-0001', 'Check-in', 'April 11, 2027')
      setCell(raw, 'Expenses', 'ex-0001', 'Date', '11 Apr 2027')
      setCell(raw, 'Expenses', 'ex-0001', 'Amount', '$3,000')
      setCell(raw, 'Checklist', 'ck-0002', 'Due', 'Early March')
      setCell(raw, 'Checklist', 'ck-0002', 'Done', '1')
    })
    const item = t.items.find((i) => i.id === 'it-0005')!
    expect(item.start).toBe('13:30')
    expect(item.end).toBe('15:00')
    expect(item.done).toBe(true)
    expect(item.order).toBe(2)
    expect(item.updatedBy).toBe('Claude')
    const booking = t.bookings.find((b) => b.id === 'bk-0002')!
    expect(booking.bookBy).toBe('2027-03-15')
    expect(booking.cancelBy).toBe('2027-03-15')
    expect(booking.booked).toBe(true)
    expect(t.stays.find((s) => s.id === 'st-0001')!.checkIn).toBe('2027-04-11')
    const expense = t.expenses.find((e) => e.id === 'ex-0001')!
    expect(expense.date).toBe('2027-04-11')
    expect(expense.amount).toBe(3000)
    const task = t.checklist.find((c) => c.id === 'ck-0002')!
    expect(task.due).toBe('Early March')
    expect(task.done).toBe(true)
  })

  it('keeps a rating from 1 to 5 and drops anything else', () => {
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0002', 'Rating', '1')
      setCell(raw, 'Itinerary', 'it-0003', 'Rating', '4.6')
      setCell(raw, 'Itinerary', 'it-0004', 'Rating', '1.2')
      setCell(raw, 'Itinerary', 'it-0005', 'Rating', '0')
      setCell(raw, 'Itinerary', 'it-0006', 'Rating', '6')
      setCell(raw, 'Itinerary', 'it-0007', 'Rating', 'great')
    })
    const rating = (id: string) => t.items.find((i) => i.id === id)!.rating
    expect(rating('it-0002')).toBe(1)
    expect(rating('it-0003')).toBe(5)
    expect(rating('it-0004')).toBe(1)
    expect(rating('it-0005')).toBeNull()
    expect(rating('it-0006')).toBeNull()
    expect(rating('it-0007')).toBeNull()
  })

  it('drops a place with no usable pin and keeps one on the equator', () => {
    const t = trip((raw) => {
      setCell(raw, 'Places', 'pl-gion', 'Lat', '')
      setCell(raw, 'Places', 'pl-hakone', 'Lng', 'east')
      addRow(raw, 'Places', { ID: 'pl-zero', Name: 'Equator', Lat: '0', Lng: '0', Checked: 'TRUE' })
    })
    expect(t.places.map((p) => p.id)).toEqual(['pl-kix', 'pl-fushimi', 'pl-zero'])
    expect(t.places.find((p) => p.id === 'pl-zero')).toMatchObject({ lat: 0, lng: 0, checked: true })
    expect(t.places.find((p) => p.id === 'pl-fushimi')!.checked).toBe(true)
  })

  it('leaves refundable unknown until someone sets it', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Refundable', '')
      setCell(raw, 'Stays', 'st-0002', 'Refundable', 'FALSE')
      setCell(raw, 'Stays', 'st-0003', 'Refundable', 'yes')
    })
    const refundable = (id: string) => t.stays.find((s) => s.id === id)!.refundable
    expect(refundable('st-0001')).toBeNull()
    expect(refundable('st-0002')).toBe(false)
    expect(refundable('st-0003')).toBe(true)
  })

  it('uses the local currency when a row leaves currency blank', () => {
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0005', 'Currency', '')
      setCell(raw, 'Expenses', 'ex-0001', 'Currency', '')
      setCell(raw, 'Bookings', 'bk-0005', 'Currency', 'USD')
    })
    expect(t.items.find((i) => i.id === 'it-0005')!.currency).toBe('JPY')
    expect(t.expenses.find((e) => e.id === 'ex-0001')!.currency).toBe('JPY')
    expect(t.bookings.find((b) => b.id === 'bk-0005')!.currency).toBe('USD')
  })

  it('reads research, votes, amenities and linked ids', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Photos', 'a.jpg, b.jpg c.jpg')
      setCell(raw, 'Bookings', 'bk-0002', 'Photo credit', 'Ada')
      setCell(raw, 'Bookings', 'bk-0002', 'Pros', ' Quiet | | Near ')
      setCell(raw, 'Bookings', 'bk-0002', 'Cons', 'Small')
      setCell(raw, 'Bookings', 'bk-0002', 'Review count', '12 reviews')
      setCell(raw, 'Bookings', 'bk-0002', 'Reviews', 'Lovely.')
      setCell(raw, 'Bookings', 'bk-0002', 'Item IDs', 'it-0005,it-0006')
      setCell(raw, 'Stays', 'st-0001', 'Votes', 'Alex, Sam')
      setCell(raw, 'Stays', 'st-0001', 'Amenities', 'Wifi, Hot tub')
      setCell(raw, 'Wishlist', 'wi-0001', 'Item IDs', 'it-0005 it-0006')
    })
    expect(t.bookings.find((b) => b.id === 'bk-0002')!.research).toEqual({
      photos: ['a.jpg', 'b.jpg', 'c.jpg'],
      photoCredit: 'Ada',
      pros: ['Quiet', 'Near'],
      cons: ['Small'],
      reviewCount: 12,
      reviews: 'Lovely.',
    })
    expect(t.bookings.find((b) => b.id === 'bk-0002')!.itemIds).toEqual(['it-0005', 'it-0006'])
    const stay = t.stays.find((s) => s.id === 'st-0001')!
    expect(stay.votes).toEqual(['Alex', 'Sam'])
    expect(stay.amenities).toEqual(['Wifi', 'Hot tub'])
    expect(t.wishlist.find((w) => w.id === 'wi-0001')!.itemIds).toEqual(['it-0005', 'it-0006'])
    expect(t.outfits.find((o) => o.id === 'of-0001')!.pieces).toEqual(['Grey hoodie', 'Trail runners'])
    expect(t.documents.find((d) => d.id === 'dc-0001')!.linkedTo).toEqual(['bk-0003'])
  })

  it('sets a deleted row aside with a label someone can restore', () => {
    const t = trip((raw) => {
      setCell(raw, 'Itinerary', 'it-0006', 'Deleted', 'TRUE')
      setCell(raw, 'Checklist', 'ck-0002', 'Deleted', 'TRUE')
      setCell(raw, 'Expenses', 'ex-0001', 'Deleted', 'TRUE')
      setCell(raw, 'Documents', 'dc-0001', 'Deleted', 'TRUE')
      setCell(raw, 'Outfits', 'of-0001', 'Deleted', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0005', 'Deleted', 'TRUE')
      setCell(raw, 'Stays', 'st-0002', 'Deleted', 'TRUE')
      setCell(raw, 'Flights', 'fl-0002', 'Deleted', 'TRUE')
      setCell(raw, 'Wishlist', 'wi-0002', 'Deleted', 'TRUE')
      setCell(raw, 'Places', 'pl-hakone', 'Deleted', 'TRUE')
      addRow(raw, 'Flights', { ID: 'fl-num', 'Flight number': 'ZZ9', Deleted: 'TRUE' })
      addRow(raw, 'Flights', { ID: 'fl-route', From: 'SEA', To: 'KIX', Deleted: 'x' })
      addRow(raw, 'Places', { ID: 'pl-blank', Name: 'Nowhere', Deleted: 'TRUE' })
    })
    expect(t.items.some((i) => i.id === 'it-0006')).toBe(false)
    expect(t.places.some((p) => p.id === 'pl-hakone' || p.id === 'pl-blank')).toBe(false)
    // The Day cell already says "Day 2", and a removed plan prefixes "Day " again.
    expect(t.deleted).toEqual([
      { tab: 'Itinerary', id: 'it-0006', label: 'Riverside stroll', from: 'Day Day 2' },
      { tab: 'Checklist', id: 'ck-0002', label: 'Slip-on shoes', from: 'Packing list' },
      { tab: 'Expenses', id: 'ex-0001', label: 'Nishiki snacks', from: 'Spending' },
      { tab: 'Documents', id: 'dc-0001', label: 'Hotel Kyoto confirmation', from: 'Documents' },
      { tab: 'Outfits', id: 'of-0001', label: "Alex's clothes", from: 'Day 2' },
      { tab: 'Bookings', id: 'bk-0005', label: 'Rail passes', from: 'Bookings' },
      { tab: 'Stays', id: 'st-0002', label: 'Backup Inn', from: 'Stays' },
      { tab: 'Flights', id: 'fl-0002', label: 'ZZ102, HND to SEA', from: 'Flights' },
      { tab: 'Flights', id: 'fl-num', label: 'ZZ9', from: 'Flights' },
      { tab: 'Flights', id: 'fl-route', label: 'SEA to KIX', from: 'Flights' },
      { tab: 'Wishlist', id: 'wi-0002', label: 'Skydiving', from: 'Ideas' },
      { tab: 'Places', id: 'pl-hakone', label: 'Hakone', from: 'Places' },
      { tab: 'Places', id: 'pl-blank', label: 'Nowhere', from: 'Places' },
    ])
  })
})

describe('converting an amount to home currency', () => {
  it('leaves a home-currency amount as it is', () => {
    const t = trip()
    expect(toHome(t, 1000, 'USD')).toBe(1000)
  })

  it('converts every other currency with the trip rate', () => {
    const t = trip()
    expect(toHome(t, 1000, 'JPY')).toBe(7)
    expect(toHome(t, 1000, 'EUR')).toBe(7)
  })

  it('uses a rate of 1 when the sheet leaves the rate blank', () => {
    const t = trip((raw) => setting(raw, 'FX rate', ''))
    expect(t.fxRate).toBe(1)
    expect(toHome(t, 50, 'JPY')).toBe(50)
  })
})
