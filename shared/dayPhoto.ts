// A day's photo follows its plans (Parth, 26 Nov 2026). Photos belong to places; a day shows the
// photo of its main plan's place, so moving plans between days moves the photos with them. The
// day's own saved photo is the fallback, or wins when it is pinned.
import { mixOf } from './balance'
import { PLACE_PHOTOS, type Photo } from './placePhotos'
import { dayItems, itemEnd, itemStart } from './time'
import type { Day, Item, Trip } from './trip'

export interface DayPhoto { photo: string; credit: string; from: 'plan' | 'day' | 'pinned' | 'none'; placeId?: string }

// What a day is about: big outings first, then sights, then rest; driving and flying last.
const WEIGHT = { Adventure: 4, Explore: 3, Relax: 2, Travel: 1 } as const

/** The plans that could stand for the day, best first: mix, then booked, then length. */
export function mainPlans(trip: Trip, day: number) {
  return dayItems(trip, day)
    .filter((i) => i.placeId && i.kind !== 'Alternative')
    .map((i) => {
      const s = itemStart(trip, i), e = itemEnd(trip, i)
      const mix = mixOf(i)
      return { item: i, score: (mix ? WEIGHT[mix] : 0) * 1000 + (i.status === 'Booked' ? 500 : 0) + (s !== null && e !== null ? Math.min((e - s) / 60_000, 480) : 0) }
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item)
}

export function dayPhoto(trip: Trip, day: Day): DayPhoto {
  if (day.photoPinned && day.photo) return { photo: day.photo, credit: day.photoCredit, from: 'pinned' }
  const places = new Map(trip.places.map((p) => [p.id, p]))
  for (const item of mainPlans(trip, day.day)) {
    const place = places.get(item.placeId)
    if (place?.photo) return { photo: place.photo, credit: place.photoCredit ?? '', from: 'plan', placeId: place.id }
  }
  if (day.photo) return { photo: day.photo, credit: day.photoCredit, from: 'day' }
  return { photo: '', credit: '', from: 'none' }
}

/** One place of the day with its photos: a stop on the day's plan, or where the night is spent. */
export interface PlacePhotos { id: string; name: string; plans: Item[]; night: boolean; photos: Photo[] }

/** What tapping the day's photo shows: every place of the day that has photos, in the day's order,
 * two or three each. A plan's own booking fills in when its place has fewer. */
export function dayPlacePhotos(trip: Trip, day: Day): PlacePhotos[] {
  const places = new Map(trip.places.map((p) => [p.id, p]))
  const groups = new Map<string, PlacePhotos>()
  const add = (g: PlacePhotos, photos: Photo[]) => {
    for (const p of photos) if (g.photos.length < PLACE_PHOTOS && !g.photos.some((x) => x.src === p.src)) g.photos.push(p)
  }
  for (const item of dayItems(trip, day.day)) {
    if (item.kind === 'Alternative') continue
    const place = places.get(item.placeId)
    const key = place?.id ?? item.id
    const group = groups.get(key) ?? { id: key, name: place?.name ?? item.plan, plans: [], night: false, photos: [] }
    groups.set(key, group)
    group.plans.push(item)
    add(group, place?.photos ?? [])
    const booking = trip.bookings.find((b) => b.id === item.bookingId || b.itemIds.includes(item.id))
    if (booking) add(group, booking.research.photos.map((src) => ({ src, credit: booking.research.photoCredit })))
  }
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  if (stay) {
    const group: PlacePhotos = { id: stay.id, name: stay.place, plans: [], night: true, photos: [] }
    add(group, stay.research.photos.map((src) => ({ src, credit: stay.research.photoCredit })))
    add(group, places.get(stay.placeId)?.photos ?? [])
    // The stay can also be a stop in the day; it keeps one entry, at the end where the night is.
    if (group.photos.length) { groups.delete(stay.placeId); groups.set(stay.id, group) }
  }
  return [...groups.values()].filter((g) => g.photos.length)
}

/** The one photo a photo card opens with: the day's main plan that has any, from its place or its
 * booking (a canyoning trip's own photo beats the café's). Then the day's saved photo. */
export function dayCardPhoto(trip: Trip, day: Day): Photo | null {
  const own = dayPhoto(trip, day)
  if (own.from !== 'pinned') {
    const groups = dayPlacePhotos(trip, day)
    for (const item of mainPlans(trip, day.day)) {
      const photo = groups.find((g) => g.plans.includes(item))?.photos[0]
      if (photo) return photo
    }
  }
  return own.photo ? { src: own.photo, credit: own.credit } : null
}
