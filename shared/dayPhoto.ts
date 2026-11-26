// A day's photo follows its plans (Parth, 26 Nov 2026). Photos belong to places; a day shows the
// photo of its main plan's place, so moving plans between days moves the photos with them. The
// day's own saved photo is the fallback, or wins when it is pinned.
import { mixOf } from './balance'
import { dayItems, itemEnd, itemStart } from './time'
import type { Day, Trip } from './trip'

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
