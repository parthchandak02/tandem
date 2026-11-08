import { describe, expect, it } from 'vitest'
import { sampleRaw } from '../sample/sample-trip'
import { buildDoc } from '../shared/doc'
import { forecastReading, look, rough, typicalReading, weatherLine, weatherPoints, type DailySeries } from '../shared/weather'
import { WeatherService } from '../server/weather'
import { Store } from '../server/store'
import { parseTrip } from '../shared/trip'
import { setCell, trip } from './helpers'

describe('where to read the weather', () => {
  it('uses where you sleep, and adds a place far from it', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Place ID', 'pl-gion')
      setCell(raw, 'Itinerary', 'it-0004', 'Place ID', 'pl-hakone')
    })
    const day2 = weatherPoints(t)['2027-04-12']
    expect(day2.map((p) => p.name)).toEqual(['Kyoto', 'Hakone'])
  })

  it('treats nearby places as one', () => {
    const t = trip((raw) => setCell(raw, 'Stays', 'st-0001', 'Place ID', 'pl-gion'))
    // Fushimi Inari is about 4 km from Gion.
    expect(weatherPoints(t)['2027-04-12'].map((p) => p.name)).toEqual(['Kyoto'])
  })
})

const series = (time: string[], extra: Record<string, (number | string | null)[]>): DailySeries => ({ time, ...extra })

describe('readings', () => {
  it('reads a forecast day', () => {
    const r = forecastReading(series(['2027-04-12'], { weather_code: [63], temperature_2m_max: [18.4], temperature_2m_min: [9.1], precipitation_probability_max: [80], precipitation_sum: [12], wind_gusts_10m_max: [30], sunrise: ['2027-04-12T05:31'], sunset: ['2027-04-12T18:20'] }), 0, 'Kyoto')
    expect(r).toMatchObject({ kind: 'forecast', high: 18.4, rainChance: 80, sunrise: '05:31' })
    expect(look(r).label).toBe('Rain')
    expect(weatherLine(r, 'C')).toBe('18° / 9°, Rain, rain 80%')
    expect(weatherLine(r, 'F')).toBe('65° / 48°, Rain, rain 80%')
    expect(rough(r)).toBe('Rain likely (80%, 12 mm)')
  })

  it('averages past years for a typical day and says it is typical', () => {
    const years = [2016, 2017, 2018, 2019].map((y, i) =>
      series([`${y}-04-11`, `${y}-04-12`], { temperature_2m_max: [0, 20 + i], temperature_2m_min: [0, 10], precipitation_sum: [0, i < 1 ? 5 : 0], sunrise: ['', `${y}-04-12T05:3${i}`] }),
    )
    const r = typicalReading(years, '2027-04-12', 'Kyoto')!
    expect(r).toMatchObject({ kind: 'typical', high: 21.5, low: 10, rainChance: 25, sunrise: '05:33', code: null })
    expect(weatherLine(r, 'C')).toBe('Typically 22° / 10°, wet 3 in 10 years')
    expect(rough(r)).toBeNull()
  })
})

describe('the daily weather check', () => {
  const setup = () => {
    const store = new Store(':memory:')
    const raw = sampleRaw()
    const d = buildDoc('sample', '', raw, '2027-01-01T00:00:00Z')
    store.putTrip('sample', d.settings, d.tabs, '2027-01-01T00:00:00Z')
    const urls: string[] = []
    const fake = async (url: string) => {
      urls.push(url)
      const q = new URL(url).searchParams
      const n = q.get('latitude')!.split(',').length
      if (url.includes('archive')) {
        const from = q.get('start_date')!
        const y = from.slice(0, 4)
        const one = { daily: series([`${y}-04-10`, `${y}-04-11`, `${y}-04-12`, `${y}-04-13`, `${y}-04-14`], { temperature_2m_max: [20, 20, 20, 20, 20], temperature_2m_min: [10, 10, 10, 10, 10], precipitation_sum: [0, 0, 3, 0, 0] }) }
        return n === 1 ? one : Array(n).fill(one)
      }
      const days = Array.from({ length: 16 }, (_, i) => new Date(Date.parse('2027-04-05') + i * 86_400_000).toISOString().slice(0, 10))
      const one = { daily: series(days, { weather_code: days.map(() => 0), temperature_2m_max: days.map(() => 25), temperature_2m_min: days.map(() => 12), precipitation_probability_max: days.map(() => 5) }) }
      return n === 1 ? one : Array(n).fill(one)
    }
    return { store, urls, service: new WeatherService(store, fake) }
  }

  it('uses a forecast inside 16 days and typical weather beyond', async () => {
    const { service, urls } = setup()
    // 5 Apr in Tokyo: the whole trip, 10 to 14 Apr, is inside the forecast.
    const w = (await service.refresh('sample', Date.parse('2027-04-05T01:00:00Z')))!
    expect(w.days['2027-04-12'][0]).toMatchObject({ kind: 'forecast', high: 25 })
    expect(urls.some((u) => u.includes('archive'))).toBe(false)

    const far = (await service.refresh('sample', Date.parse('2026-11-08T01:00:00Z')))!
    expect(far.days['2027-04-12'][0]).toMatchObject({ kind: 'typical', high: 20, rainChance: 100 })
    expect(urls.filter((u) => u.includes('archive'))).toHaveLength(10)
    expect(far.typicalYears).toBe('2016 to 2025')
  })

  it('checks once a day, early in the morning on the trip', async () => {
    const { service, store } = setup()
    const t = () => parseTrip(store.getDoc('sample', '')!)
    const first = Date.parse('2027-04-05T00:00:00Z') // 9 AM in Tokyo
    expect(service.due(t(), first)).toBe(true)
    await service.refresh('sample', first)
    expect(service.due(t(), first + 3 * 3_600_000)).toBe(false)
    // Next day at 2 AM Tokyo: too early. At 5 AM: due.
    expect(service.due(t(), Date.parse('2027-04-05T17:00:00Z'))).toBe(false)
    expect(service.due(t(), Date.parse('2027-04-05T20:00:00Z'))).toBe(true)
    // After the trip, no more checks.
    expect(service.due(t(), Date.parse('2027-04-20T00:00:00Z'))).toBe(false)
  })
})
