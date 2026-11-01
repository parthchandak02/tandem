// What the map shows, worked out from the trip alone so the phone and the server agree.
import { localDate, dayItems } from './time'
import type { Item, Place, Trip } from './trip'

export type Mode = 'plan' | 'trip'

/** Planning runs until the trip starts, then the app becomes the trip. */
export const autoMode = (trip: Trip, now: number): Mode => (localDate(now, trip.timeZone) < trip.startDate ? 'plan' : 'trip')

export interface Leg {
  coords: [number, number][]
  minutes: number
  km: number
}
export type Lines = Record<string, Leg>

export const legKey = (a: Place, b: Place) => `${a.id}>${b.id}`

const inRoute = (i: Item) => i.kind !== 'Alternative' && i.status !== 'Optional'

const stayPlace = (trip: Trip, places: Map<string, Place>, day: number): Place | undefined => {
  const stayId = trip.days.find((d) => d.day === day)?.nightAt
  const placeId = trip.stays.find((s) => s.id === stayId)?.placeId
  return placeId ? places.get(placeId) : undefined
}

/** The day's route: from last night's bed, through what is planned, to tonight's bed. */
export function dayStops(trip: Trip, day: number): Place[] {
  const places = new Map(trip.places.map((p) => [p.id, p]))
  const stops = [
    stayPlace(trip, places, day - 1),
    ...dayItems(trip, day).filter(inRoute).map((i) => places.get(i.placeId)),
    stayPlace(trip, places, day),
  ]
  return stops.filter((p): p is Place => !!p).filter((p, i, all) => p.id !== all[i - 1]?.id)
}

export interface TripLeg {
  key: string
  day: number
  from: Place
  to: Place
}

export function tripLegs(trip: Trip): TripLeg[] {
  return trip.days.flatMap((d) => {
    const stops = dayStops(trip, d.day)
    return stops.slice(1).map((to, i) => ({ key: legKey(stops[i], to), day: d.day, from: stops[i], to }))
  })
}

export type PinState = 'booked' | 'todo' | 'free' | 'optional'

export interface Pin {
  place: Place
  days: number[]
  items: Item[]
  stay: boolean
  state: PinState
}

const RANK: PinState[] = ['optional', 'free', 'booked', 'todo']
const stateOf = (status: string): PinState =>
  status === 'To book' || status === 'Verify' ? 'todo' : status === 'Booked' ? 'booked' : status === 'Optional' ? 'optional' : 'free'

/** One pin per place. The state shown is the one that most needs attention. */
export function tripPins(trip: Trip): Pin[] {
  const pins = new Map<string, Pin>()
  const at = (place: Place) => {
    const pin = pins.get(place.id) ?? { place, days: [], items: [], stay: false, state: 'optional' as PinState }
    pins.set(place.id, pin)
    return pin
  }
  const raise = (pin: Pin, state: PinState) => {
    if (RANK.indexOf(state) > RANK.indexOf(pin.state)) pin.state = state
  }
  const places = new Map(trip.places.map((p) => [p.id, p]))
  for (const item of trip.items) {
    const place = places.get(item.placeId)
    if (!place || item.status === 'Skip') continue
    const pin = at(place)
    pin.items.push(item)
    if (!pin.days.includes(item.day)) pin.days.push(item.day)
    raise(pin, item.kind === 'Alternative' ? 'optional' : stateOf(item.status))
  }
  for (const day of trip.days) {
    const stay = trip.stays.find((s) => s.id === day.nightAt)
    const place = stay && places.get(stay.placeId)
    if (!stay || !place) continue
    const pin = at(place)
    pin.stay = true
    if (!pin.days.includes(day.day)) pin.days.push(day.day)
    raise(pin, trip.bookings.find((b) => b.id === stay.bookingId)?.booked ? 'booked' : 'todo')
  }
  return [...pins.values()].map((p) => ({ ...p, days: p.days.sort((a, b) => a - b) }))
}

/** Directions keep working from the pin when an item has no link of its own. */
export function directionsUrl(trip: Trip, item: Item): string {
  if (item.mapsUrl) return item.mapsUrl
  const place = trip.places.find((p) => p.id === item.placeId)
  if (place) return `https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(place.name)}`
  return `https://maps.apple.com/?q=${encodeURIComponent(item.where || item.plan)}`
}
