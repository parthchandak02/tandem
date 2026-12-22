// Weather for every day of a trip. Forecasts only reach about 16 days ahead, so further out a day
// shows what is typical for that date instead, from ten past years, and says so. Never mixed up.

import { dayItems, isActive } from './time'
import type { Place, Trip } from './trip'

export const FORECAST_DAYS = 16
export const TYPICAL_YEARS = 10
/** Typical weather reads this many days either side of the date too. One date in ten years is only
 * ten days, so neighbouring dates swung from 20% to 70% wet by luck; two weeks around it is 150. */
export const TYPICAL_WINDOW = 7
/** A place this far from the others on a day gets its own forecast, like Milford Sound from Te Anau. */
const SEPARATE_KM = 40
const MAX_POINTS = 3

export interface WeatherPoint {
  name: string
  lat: number
  lng: number
}

export interface WeatherReading {
  date: string
  name: string
  kind: 'forecast' | 'typical'
  /** WMO weather code. Forecast only. */
  code: number | null
  /** Degrees Celsius. */
  high: number | null
  low: number | null
  /** Forecast: chance of rain, %. Typical: share of past days around the date with at least 1 mm, %. */
  rainChance: number | null
  rainMm: number | null
  /** km/h */
  wind: number | null
  gusts: number | null
  /** Local HH:MM. */
  sunrise: string
  sunset: string
  uv: number | null
}

export interface TripWeather {
  tripId: string
  fetchedAt: string
  /** Readings per date, the night's place first. */
  days: Record<string, WeatherReading[]>
  /** Years averaged for typical readings, like "2016 to 2025". */
  typicalYears: string
}

const km = (a: WeatherPoint, b: WeatherPoint) => {
  const r = Math.PI / 180
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r)
  const y = (b.lat - a.lat) * r
  return Math.sqrt(x * x + y * y) * 6371
}

/** "Queenstown finale" is still Queenstown. */
const townName = (base: string) => base.replace(/\s+(finale|start|again|return)$/i, '').trim()

const point = (p: Place): WeatherPoint => ({ name: p.name, lat: p.lat, lng: p.lng })

/** Where to read the weather each day: where you sleep, plus anywhere far from it you go that day. */
export function weatherPoints(trip: Trip): Record<string, WeatherPoint[]> {
  const place = (id: string) => trip.places.find((p) => p.id === id)
  const out: Record<string, WeatherPoint[]> = {}
  for (const d of trip.days) {
    if (!d.date) continue
    const stay = trip.stays.find((s) => s.id === d.nightAt)
    const night = stay && place(stay.placeId)
    const candidates = [
      ...(night ? [{ ...point(night), name: townName(stay.base) || night.name }] : []),
      ...dayItems(trip, d.day).filter(isActive).flatMap((i) => {
        const p = place(i.placeId)
        return p ? [point(p)] : []
      }),
    ]
    const chosen: WeatherPoint[] = []
    for (const c of candidates) {
      if (chosen.length >= MAX_POINTS) break
      if (chosen.every((x) => km(x, c) > SEPARATE_KM)) chosen.push(c)
    }
    if (chosen.length) out[d.date] = chosen
  }
  return out
}

/** Rounded so nearby places share one reading and one request. */
export const pointKey = (p: { lat: number; lng: number }) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`

const CODES: [number[], string, WeatherLook][] = [
  [[0], 'Clear', 'sun'],
  [[1], 'Mostly clear', 'sun'],
  [[2], 'Partly cloudy', 'partly'],
  [[3], 'Cloudy', 'cloud'],
  [[45, 48], 'Fog', 'fog'],
  [[51, 53, 55, 56, 57], 'Drizzle', 'rain'],
  [[61, 63, 66], 'Rain', 'rain'],
  [[65, 67], 'Heavy rain', 'rain'],
  [[71, 73, 75, 77, 85, 86], 'Snow', 'snow'],
  [[80, 81], 'Showers', 'rain'],
  [[82], 'Heavy showers', 'rain'],
  [[95, 96, 99], 'Thunderstorms', 'storm'],
]
export type WeatherLook = 'sun' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'

/** What the sky looks like. A typical day has no code, so its look comes from how often it rains. */
export function look(r: WeatherReading): { label: string; look: WeatherLook } {
  if (r.kind === 'forecast' && r.code !== null) {
    const hit = CODES.find(([codes]) => codes.includes(r.code as number))
    if (hit) return { label: hit[1], look: hit[2] }
  }
  const rain = r.rainChance ?? 0
  if (rain >= 50) return { label: 'Often wet', look: 'rain' }
  if (rain >= 25) return { label: 'Sometimes wet', look: 'partly' }
  return { label: 'Usually dry', look: 'sun' }
}

/** How often it rains, in words anyone can picture: "3 in 10 days". */
export const rainOdds = (chance: number) => `${Math.round(chance / 10)} in 10 days`

export type TempUnit = 'F' | 'C'
export const temp = (c: number | null, unit: TempUnit) => (c === null ? '' : `${Math.round(unit === 'F' ? c * 1.8 + 32 : c)}°`)

/** A written note's temperatures in the reader's unit: "about 8°C" or "18 to 24°C" becomes "about 46°"
 * or "64 to 75°" for someone reading in Fahrenheit. Notes are always written in °C. */
export const tempsIn = (text: string, unit: TempUnit): string =>
  text.replace(/(-?\d+)(?: to (-?\d+))? ?°C\b/g, (_, from: string, to?: string) => (to ? `${temp(+from, unit).slice(0, -1)} to ${temp(+to, unit)}` : temp(+from, unit)))

/** "18° / 9°, rain 70%" or "Typically 21° / 11°, rain 3 in 10 days". */
export function weatherLine(r: WeatherReading, unit: TempUnit): string {
  const temps = r.high !== null && r.low !== null ? `${temp(r.high, unit)} / ${temp(r.low, unit)}` : ''
  if (r.kind === 'typical') {
    const wet = r.rainChance === null ? '' : `rain ${rainOdds(r.rainChance)}`
    return [temps && `Typically ${temps}`, wet].filter(Boolean).join(', ')
  }
  const rain = r.rainChance !== null && r.rainChance >= 20 ? `rain ${r.rainChance}%` : ''
  const wind = r.gusts !== null && r.gusts >= 50 ? `gusts ${Math.round(unit === 'F' ? r.gusts / 1.609 : r.gusts)} ${unit === 'F' ? 'mph' : 'km/h'}` : ''
  return [temps, look(r).label, rain, wind].filter(Boolean).join(', ')
}

/** Rough enough to change an outdoor plan: likely, real rain, or strong gusts. */
export function rough(r: WeatherReading): string | null {
  if (r.kind !== 'forecast') return null
  if ((r.rainChance ?? 0) >= 70 && (r.rainMm ?? 0) >= 5) return `Rain likely (${r.rainChance}%, ${Math.round(r.rainMm ?? 0)} mm)`
  if ((r.gusts ?? 0) >= 60) return `Strong wind (gusts to ${Math.round(r.gusts ?? 0)} km/h)`
  if ([95, 96, 99].includes(r.code ?? -1)) return 'Thunderstorms'
  return null
}

// What Open-Meteo returns for one place, daily.
export interface DailySeries {
  time: string[]
  [key: string]: (number | string | null)[]
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const hhmm = (v: unknown) => (typeof v === 'string' ? (v.split('T')[1] ?? '').slice(0, 5) : '')

/** One day of a forecast series, as a reading. */
export function forecastReading(daily: DailySeries, i: number, name: string): WeatherReading {
  return {
    date: daily.time[i], name, kind: 'forecast',
    code: num(daily.weather_code?.[i]), high: num(daily.temperature_2m_max?.[i]), low: num(daily.temperature_2m_min?.[i]),
    rainChance: num(daily.precipitation_probability_max?.[i]), rainMm: num(daily.precipitation_sum?.[i]),
    wind: num(daily.wind_speed_10m_max?.[i]), gusts: num(daily.wind_gusts_10m_max?.[i]),
    sunrise: hhmm(daily.sunrise?.[i]), sunset: hhmm(daily.sunset?.[i]), uv: num(daily.uv_index_max?.[i]),
  }
}

const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null)
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null
}

/** Averages the days around the same calendar date across past years. Each series covers one year. */
export function typicalReading(years: DailySeries[], date: string, name: string): WeatherReading | null {
  const md = date.slice(5)
  const days = years.flatMap((y) => {
    let i = y.time.findIndex((t) => t.slice(5) === md)
    if (i < 0 && md === '02-29') i = y.time.findIndex((t) => t.slice(5) === '02-28')
    return i < 0 ? [] : [{ y, i }]
  })
  if (!days.length) return null
  const pick = (key: string) => days.flatMap(({ y, i }) => (y[key] ?? []).slice(Math.max(0, i - TYPICAL_WINDOW), i + TYPICAL_WINDOW + 1).map(num))
  const rain = pick('precipitation_sum')
  const wet = rain.filter((x) => x !== null)
  const last = days[days.length - 1]
  return {
    date, name, kind: 'typical', code: null,
    high: mean(pick('temperature_2m_max')), low: mean(pick('temperature_2m_min')),
    rainChance: wet.length ? Math.round((wet.filter((x) => (x as number) >= 1).length / wet.length) * 100) : null,
    rainMm: mean(rain), wind: mean(pick('wind_speed_10m_max')), gusts: null,
    // Sunrise moves by only a minute or two from year to year, so the latest year stands in.
    sunrise: hhmm(last.y.sunrise?.[last.i]), sunset: hhmm(last.y.sunset?.[last.i]), uv: null,
  }
}

/** The reading for where you sleep that day, which leads every weather line. */
export const mainReading = (w: TripWeather | null | undefined, date: string): WeatherReading | null => w?.days[date]?.[0] ?? null
