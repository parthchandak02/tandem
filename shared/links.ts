// Flight searches built from the flight details, so a link can't be mistyped. Each format was
// checked to open the right route: Google Flights reads its q text only in this exact wording,
// and stops understanding it if an airline name is added.
import type { Flight, Trip } from './trip'

export interface FlightSearch {
  google: string
  kayak: string
  skyscanner: string
}

const code = (s: string) => s.trim().toUpperCase()

/** One search for a whole ticket: first departure to final arrival, on the first day. */
export function flightSearch(trip: Trip, flights: Flight[]): FlightSearch | null {
  const legs = [...flights].sort((a, b) => a.depart.localeCompare(b.depart))
  const first = legs[0]
  const last = legs.at(-1)
  const date = first?.depart.slice(0, 10)
  if (!first || !last || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null
  const from = code(first.from)
  const to = code(last.to)
  if (!from || !to) return null
  const adults = Math.max(trip.travellers.length, 1)
  const airline = first.flightNumber.match(/^[A-Z0-9]{2}(?=\d)/i)?.[0].toUpperCase()
  return {
    google: `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights to ${to} from ${from} on ${date} oneway`)}&hl=en&curr=${trip.homeCurrency}`,
    kayak: `https://www.kayak.com/flights/${from}-${to}/${date}/${adults}adults${airline ? `?fs=airlines=${airline}` : ''}`,
    skyscanner: `https://www.skyscanner.com/transport/flights/${from.toLowerCase()}/${to.toLowerCase()}/${date!.slice(2).replace(/-/g, '')}/?adultsv2=${adults}&cabinclass=economy`,
  }
}

/** The flights a booking pays for. */
export const bookingFlights = (trip: Trip, bookingId: string) => trip.flights.filter((f) => f.bookingId === bookingId)
