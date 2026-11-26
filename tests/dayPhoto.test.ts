import { describe, expect, it } from 'vitest'
import { dayPhoto } from '../shared/dayPhoto'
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
