// Fetches the weather for every trip day once a day, so both phones read one saved copy and the
// free Open-Meteo service is asked as little as possible. Typical weather for a date never
// changes, so it's worked out once per place and kept.

import { localDate } from '../shared/time'
import { parseTrip, type Trip } from '../shared/trip'
import {
  FORECAST_DAYS, TYPICAL_WINDOW, TYPICAL_YEARS, forecastReading, pointKey, typicalReading, weatherPoints,
  type DailySeries, type TripWeather, type WeatherPoint, type WeatherReading,
} from '../shared/weather'
import type { Store } from './store'

const FORECAST = 'https://api.open-meteo.com/v1/forecast'
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive'
const FORECAST_FIELDS = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset,uv_index_max'
const ARCHIVE_FIELDS = 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,sunrise,sunset'
/** The day's check waits until early morning on the trip, after the overnight forecast runs. */
const CHECK_FROM_HOUR = 4

type Fetcher = (url: string) => Promise<unknown>
/** Which Open-Meteo endpoint failed: forecast (near term) or archive (typical years). */
export const weatherSource = (url: string) => (url.includes('archive') ? 'archive' : 'forecast')
/** Open-Meteo counts calls by the minute, so a busy answer clears after one. */
const BUSY_WAIT_MS = 61_000
const BUSY_TRIES = 3
const defaultFetch: Fetcher = async (url) => {
  let res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  for (let i = 0; res.status === 429 && i < BUSY_TRIES; i++) {
    await new Promise((done) => setTimeout(done, BUSY_WAIT_MS))
    res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  }
  if (!res.ok) throw new Error(`weather ${weatherSource(url)} HTTP ${res.status}`)
  return res.json()
}

/** Open-Meteo answers one place with an object and several with a list. */
const many = (json: unknown): { daily: DailySeries }[] => (Array.isArray(json) ? json : [json]) as { daily: DailySeries }[]
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const shiftYear = (iso: string, offset: number) => {
  const y = Number(iso.slice(0, 4)) + offset
  const md = iso.slice(4)
  return `${y}${md === '-02-29' && !isLeapYear(y) ? '-02-28' : md}`
}
const hourIn = (at: number, zone: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(at))

export class WeatherService {
  private running = new Set<string>()

  constructor(private store: Store, private get: Fetcher = defaultFetch) {}

  read(tripId: string): TripWeather | null {
    return this.store.getKv<TripWeather>(`weather:${tripId}`)
  }

  /** True when today's check is still to do: a new day on the trip, or new places to cover. */
  due(trip: Trip, now: number): boolean {
    if (trip.endDate && localDate(now, trip.timeZone) > trip.endDate) return false
    const saved = this.read(trip.id)
    if (!saved) return true
    if (this.signature(trip) !== this.store.getKv<string>(`weather-sig:${trip.id}`)) return true
    const today = localDate(now, trip.timeZone)
    return localDate(Date.parse(saved.fetchedAt), trip.timeZone) < today && hourIn(now, trip.timeZone) >= CHECK_FROM_HOUR
  }

  private signature(trip: Trip) {
    // The window is part of it, so a change to how typical weather is worked out reads it again.
    return JSON.stringify([TYPICAL_WINDOW, ...Object.entries(weatherPoints(trip)).map(([d, ps]) => [d, ps.map(pointKey)])])
  }

  async refresh(tripId: string, now = Date.now()): Promise<TripWeather | null> {
    if (this.running.has(tripId)) return null
    const doc = this.store.getDoc(tripId, new Date(now).toISOString())
    if (!doc) return null
    const trip = parseTrip(doc)
    this.running.add(tripId)
    try {
      const byDate = weatherPoints(trip)
      const unique = new Map<string, WeatherPoint>()
      for (const ps of Object.values(byDate)) for (const p of ps) unique.set(pointKey(p), p)
      const points = [...unique.values()]
      const today = localDate(now, trip.timeZone)
      const lastForecast = shift(today, FORECAST_DAYS - 1)
      const dates = Object.keys(byDate)

      const forecast = new Map<string, DailySeries>()
      if (points.length && dates.some((d) => d >= today && d <= lastForecast)) {
        const q = new URLSearchParams({ latitude: points.map((p) => p.lat.toFixed(3)).join(','), longitude: points.map((p) => p.lng.toFixed(3)).join(','), daily: FORECAST_FIELDS, timezone: trip.timeZone, forecast_days: String(FORECAST_DAYS) })
        many(await this.get(`${FORECAST}?${q}`)).forEach((r, i) => forecast.set(pointKey(points[i]), r.daily))
      }

      const typical = await this.typical(trip, points, dates.filter((d) => d > lastForecast || d < today), now)
      const days: Record<string, WeatherReading[]> = {}
      for (const [date, ps] of Object.entries(byDate)) {
        days[date] = ps.flatMap((p) => {
          const f = forecast.get(pointKey(p))
          const i = f?.time.indexOf(date) ?? -1
          if (f && i >= 0) return [forecastReading(f, i, p.name)]
          const t = typical.get(pointKey(p))
          const r = t ? typicalReading(t, date, p.name) : null
          return r ? [r] : []
        })
      }
      const year = new Date(now).getUTCFullYear()
      const out: TripWeather = { tripId, fetchedAt: new Date(now).toISOString(), days, typicalYears: `${year - TYPICAL_YEARS} to ${year - 1}` }
      this.store.putKv(`weather:${tripId}`, out)
      this.store.putKv(`weather-sig:${tripId}`, this.signature(trip))
      return out
    } finally {
      this.running.delete(tripId)
    }
  }

  /** Past years for the trip's dates, per place. Kept for good, since the past doesn't change. */
  private async typical(trip: Trip, points: WeatherPoint[], dates: string[], now: number): Promise<Map<string, DailySeries[]>> {
    const out = new Map<string, DailySeries[]>()
    if (!dates.length || !points.length) return out
    const first = dates.reduce((a, b) => (a < b ? a : b))
    const last = dates.reduce((a, b) => (a > b ? a : b))
    const range = `${first.slice(5)}:${last.slice(5)}:${TYPICAL_WINDOW}`
    const missing = points.filter((p) => {
      const saved = this.store.getKv<{ range: string; years: DailySeries[] }>(`typical:${pointKey(p)}`)
      if (saved && saved.range === range) out.set(pointKey(p), saved.years)
      return !out.has(pointKey(p))
    })
    if (!missing.length) return out
    const thisYear = new Date(now).getUTCFullYear()
    const years = new Map<string, DailySeries[]>()
    for (let y = thisYear - TYPICAL_YEARS; y < thisYear; y++) {
      // A trip that crosses New Year reads across two calendar years, in the same order.
      const offset = y - Number(first.slice(0, 4))
      const from = shiftYear(shift(first, -TYPICAL_WINDOW), offset)
      const wanted = shiftYear(shift(last, TYPICAL_WINDOW), offset)
      // The archive runs about five days behind, which a New Year trip's last week can run into.
      const newest = shift(new Date(now).toISOString().slice(0, 10), -6)
      const to = wanted > newest ? newest : wanted
      const q = new URLSearchParams({ latitude: missing.map((p) => p.lat.toFixed(3)).join(','), longitude: missing.map((p) => p.lng.toFixed(3)).join(','), start_date: from, end_date: to, daily: ARCHIVE_FIELDS, timezone: trip.timeZone })
      many(await this.get(`${ARCHIVE}?${q}`)).forEach((r, i) => {
        const key = pointKey(missing[i])
        years.set(key, [...(years.get(key) ?? []), r.daily])
      })
    }
    for (const p of missing) {
      const series = years.get(pointKey(p)) ?? []
      this.store.putKv(`typical:${pointKey(p)}`, { range, years: series })
      out.set(pointKey(p), series)
    }
    return out
  }

  /** Checks every hour whether any trip is due its daily look. */
  start(intervalMs = 60 * 60_000): () => void {
    const tick = () => {
      for (const t of this.store.listTrips()) {
        const doc = this.store.getDoc(t.id, new Date().toISOString())
        if (doc && this.due(parseTrip(doc), Date.now())) void this.refresh(t.id).catch((e) => console.error('weather', t.id, 'refresh failed:', e instanceof Error ? e.message : String(e)))
      }
    }
    tick()
    const timer = setInterval(tick, intervalMs)
    return () => clearInterval(timer)
  }
}
