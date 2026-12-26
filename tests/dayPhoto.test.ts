import { describe, expect, it } from 'vitest'
import { dayCardPhoto, dayPhoto, dayPlacePhotos } from '../shared/dayPhoto'
import { readPlacePhotos, writePlacePhotos } from '../shared/placePhotos'
import { validate } from '../shared/validate'
import { setCell, trip } from './helpers'

// Photos follow plans (Parth, 26 Nov 2026): a day shows its main plan's place photo.
describe('day photos follow the plans', () => {
  it('uses the day photo while no place has one', () => {
    const t = trip()
    const d = t.days.find((x) => x.photo) ?? t.days[1]
    expect(dayPhoto(t, d).from === 'day' || dayPhoto(t, d).from === 'none').toBe(true)
  })
  it('shows the main plan place photo, and moving the plan moves the photo', () => {
    const base = trip()
    const day = base.days.find((d) => base.items.some((i) => i.day === d.day && i.placeId))!
    const item = base.items.find((i) => i.day === day.day && i.placeId)!
    const t = trip((raw) => { setCell(raw, 'Places', item.placeId, 'Photo', '/photos/test/place.jpg'); setCell(raw, 'Places', item.placeId, 'Photo credit', 'Someone, CC0') })
    expect(dayPhoto(t, t.days.find((d) => d.day === day.day)!)).toMatchObject({ photo: '/photos/test/place.jpg', from: 'plan' })
    const other = t.days.find((d) => d.day !== day.day && !t.items.some((i) => i.day === d.day && i.placeId === item.placeId))!
    const moved = trip((raw) => { setCell(raw, 'Places', item.placeId, 'Photo', '/photos/test/place.jpg'); setCell(raw, 'Itinerary', item.id, 'Day', String(other.day)) })
    expect(dayPhoto(moved, moved.days.find((d) => d.day === other.day)!).photo).toBe('/photos/test/place.jpg')
  })
  it('a pinned day keeps its own photo, and the check names days off their plans', () => {
    const base = trip()
    const day = base.days.find((d) => base.items.some((i) => i.day === d.day && i.placeId))!
    const item = base.items.find((i) => i.day === day.day && i.placeId)!
    const pinned = trip((raw) => {
      setCell(raw, 'Days', day.id, 'Photo', '/photos/test/day.jpg')
      setCell(raw, 'Days', day.id, 'Photo pinned', 'TRUE')
      setCell(raw, 'Places', item.placeId, 'Photo', '/photos/test/place.jpg')
    })
    expect(dayPhoto(pinned, pinned.days.find((d) => d.id === day.id)!)).toMatchObject({ photo: '/photos/test/day.jpg', from: 'pinned' })
    // Some other place has a photo, so the trip uses place photos; this day's plans have none.
    const unused = base.places.find((p) => !base.items.some((i) => i.placeId === p.id)) ?? base.places.find((p) => p.id !== item.placeId)!
    const off = validate(trip((raw) => setCell(raw, 'Places', unused.id, 'Photo', '/x.jpg')), '2027-01-01')
    expect(off.some((p) => p.rule === 'photo')).toBe(true)
  })
})

// Tapping a photo card shows two or three photos of each place that day (Parth, 24 Dec 2026).
describe('dayPlacePhotos', () => {
  const photo = (raw: Parameters<NonNullable<Parameters<typeof trip>[0]>>[0], id: string, n: number) => {
    const cells = writePlacePhotos(Array.from({ length: n }, (_, i) => ({ src: `/photos/test/${id}-${i}.jpg`, credit: `By ${i}, CC0` })))
    for (const [k, v] of Object.entries(cells)) setCell(raw, 'Places', id, k, v)
  }

  it('groups a day by place in its order, with the stay last and three photos at most', () => {
    const t = trip((raw) => {
      photo(raw, 'pl-fushimi', 2)
      photo(raw, 'pl-gion', 5)
      setCell(raw, 'Stays', 'st-0001', 'Photos', '/photos/test/stay.jpg')
    })
    const groups = dayPlacePhotos(t, t.days.find((d) => d.day === 2)!)
    expect(groups.map((g) => [g.name, g.photos.length, g.night])).toEqual([['Fushimi Inari', 2, false], ['Gion', 3, false], ['Hotel Kyoto Sample', 1, true]])
    expect(groups[1].photos[1]).toEqual({ src: '/photos/test/pl-gion-1.jpg', credit: 'By 1, CC0' })
  })

  it('fills in from the plan\'s booking and leaves out places with no photo', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0002', 'Photos', '/photos/test/tea.jpg'))
    expect(dayPlacePhotos(t, t.days.find((d) => d.day === 2)!).map((g) => g.photos.map((p) => p.src))).toEqual([['/photos/test/tea.jpg']])
  })
})

describe('dayCardPhoto', () => {
  it("opens with the main plan's booking photo before a smaller plan's place photo", () => {
    const day = (t: ReturnType<typeof trip>) => t.days.find((d) => d.day === 2)!
    const t = trip((raw) => {
      setCell(raw, 'Places', 'pl-gion', 'Photo', '/photos/test/gion.jpg')
      setCell(raw, 'Itinerary', 'it-0004', 'Booking ID', 'bk-0005')
      setCell(raw, 'Bookings', 'bk-0005', 'Photos', '/photos/test/hike.jpg')
    })
    expect(dayCardPhoto(t, day(t))?.src).toBe('/photos/test/hike.jpg')
    const none = trip()
    expect(dayCardPhoto(none, day(none))).toBeNull()
  })
})

describe('place photos', () => {
  it('keeps each photo with its own credit, and reads a place with only a main photo', () => {
    const photos = [{ src: '/a.jpg', credit: 'Ann, CC BY 4.0' }, { src: '/b.jpg', credit: 'Bo | Co, CC0' }]
    expect(readPlacePhotos(writePlacePhotos(photos))).toEqual(photos)
    expect(readPlacePhotos({ Photo: '/a.jpg', 'Photo credit': 'Ann' })).toEqual([{ src: '/a.jpg', credit: 'Ann' }])
    expect(readPlacePhotos({})).toEqual([])
  })
})
