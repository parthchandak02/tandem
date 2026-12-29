// What the map shows, worked out from the trip alone so the phone and the server agree.
import { bookState } from './status'
import { AIRPORTS } from './airports'
import { localDate, dayItems, isOptional } from './time'
import type { Item, Place, Stay, Trip } from './trip'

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

const inRoute = (i: Item) => i.kind !== 'Alternative' && !isOptional(i)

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

/** From each stay option to the next morning's first plan, so options can be compared by drive. */
export interface OptionLeg extends TripLeg { stayId: string }
export function optionLegs(trip: Trip): OptionLeg[] {
  const places = new Map(trip.places.map((p) => [p.id, p]))
  return trip.stays.flatMap((s) => {
    const from = places.get(s.placeId)
    const morning = trip.days.find((d) => s.checkIn && d.date > s.checkIn)
    if (!from || !morning || (s.checkOut && morning.date > s.checkOut)) return []
    const first = dayItems(trip, morning.day).map((i) => places.get(i.placeId)).find((p) => p && p.id !== from.id)
    return first ? [{ key: legKey(from, first), day: morning.day, from, to: first, stayId: s.id }] : []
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
    const state = bookState(trip, item)
    raise(pin, state === 'alt' ? 'optional' : state)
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

export interface FlightArc {
  id: string
  label: string
  day: number | null
  from: string
  to: string
  coords: [number, number][]
  middle: [number, number]
  /** Compass heading at the middle of the arc, for the plane icon. */
  bearing: number
}

const ARC_POINTS = 48
const ARC_LIFT = 0.32
const mercatorY = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI
const latitude = (y: number) => ((2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2) * 180) / Math.PI

/** Flights as curves that lift off the map. The curve is worked out flat, so it looks even at any zoom. */
export function flightArcs(trip: Trip): FlightArc[] {
  return trip.flights.flatMap((f) => {
    const a = AIRPORTS[f.from.trim().toUpperCase()]
    const b = AIRPORTS[f.to.trim().toUpperCase()]
    if (!a || !b) return []
    // Goes the short way round, which can carry the longitude past 180.
    const toLng = b[1] + (b[1] - a[1] > 180 ? -360 : b[1] - a[1] < -180 ? 360 : 0)
    const [x0, y0] = [a[1], mercatorY(a[0])]
    const [x1, y1] = [toLng, mercatorY(b[0])]
    const [dx, dy] = [x1 - x0, y1 - y0]
    // Lift towards the top of the map, whichever way the flight goes.
    const side = dx >= 0 ? 1 : -1
    const [cx, cy] = [(x0 + x1) / 2 - dy * ARC_LIFT * side, (y0 + y1) / 2 + dx * ARC_LIFT * side]
    const coords = Array.from({ length: ARC_POINTS + 1 }, (_, n): [number, number] => {
      const t = n / ARC_POINTS
      const u = 1 - t
      return [u * u * x0 + 2 * u * t * cx + t * t * x1, latitude(u * u * y0 + 2 * u * t * cy + t * t * y1)]
    })
    return [{
      id: f.id,
      label: f.flightNumber,
      day: trip.days.find((d) => d.date === f.depart.slice(0, 10))?.day ?? null,
      from: f.from.trim().toUpperCase(),
      to: f.to.trim().toUpperCase(),
      coords,
      middle: coords[ARC_POINTS / 2],
      bearing: (Math.atan2(dx, dy) * 180) / Math.PI,
    }]
  })
}

/** "2 h 37 min", "45 min". */
export function driveTime(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

/** Directions keep working from the pin when an item has no link of its own. */
export function directionsUrl(trip: Trip, item: Item): string {
  if (item.mapsUrl) return item.mapsUrl
  const place = trip.places.find((p) => p.id === item.placeId)
  if (place) return `https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(place.name)}`
  return `https://maps.apple.com/?q=${encodeURIComponent(item.where || item.plan)}`
}

/** Directions to a stay: pin coordinates when known, else the street address or town. */
export function stayDirectionsUrl(trip: Trip, stay: Stay): string {
  const place = trip.places.find((p) => p.id === stay.placeId)
  if (place) return `https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(stay.place)}`
  return `https://maps.apple.com/?q=${encodeURIComponent(stay.address || `${stay.place} ${stay.base}`)}`
}

/** With no signal, Directions stays on the saved map. A missing reading counts as online. */
export const stayOnSavedMap = (online: boolean | undefined) => online === false

/** The pin Directions should focus, or null so the day's map is shown instead. */
export function pinForDirections(trip: Trip, placeId: string | undefined): string | null {
  return placeId && trip.places.some((p) => p.id === placeId) ? placeId : null
}
