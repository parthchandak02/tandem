import { describe, expect, it, vi } from 'vitest'
import { sampleRaw } from '../sample/sample-trip'
import { buildDoc } from '../shared/doc'
import { forecastReading, look, rough, tempsIn, typicalReading, weatherLine, weatherPoints, type DailySeries } from '../shared/weather'
import { WeatherService, weatherSource } from '../server/weather'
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

  /** Consecutive days of one year, each value the same except on the days named. */
  const run = (from: string, n: number, high: number, rain: Record<string, number> = {}): DailySeries => {
    const time = Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10))
    return series(time, { temperature_2m_max: time.map(() => high), temperature_2m_min: time.map(() => high - 10), precipitation_sum: time.map((t) => rain[t] ?? 0), sunrise: time.map((t) => `${t}T05:${t.slice(8)}`) })
  }

  it('averages the two weeks around the date in past years and says it is typical', () => {
    // 15 days a year, 3 of the 60 wet; the 8th day before the date is out of the window.
    const years = [2016, 2017, 2018, 2019].map((y, i) => run(`${y}-04-04`, 20, 20 + i, i ? {} : { '2016-04-04': 50, '2016-04-05': 5, '2016-04-12': 5, '2016-04-19': 5 }))
    const r = typicalReading(years, '2027-04-12', 'Kyoto')!
    expect(r).toMatchObject({ kind: 'typical', high: 21.5, low: 11.5, rainChance: 5, rainMm: 0.3, sunrise: '05:12', code: null })
    expect(weatherLine({ ...r, rainChance: 34 }, 'C')).toBe('Typically 22° / 12°, rain 3 in 10 days')
    expect(rough(r)).toBeNull()
  })

  it('centres 02-29 on itself, or on 02-28 in a year without one', () => {
    const years = [run('2024-02-20', 20, 20), run('2025-02-20', 20, 14)]
    expect(typicalReading(years, '2028-02-29', 'Kyoto')).toMatchObject({ date: '2028-02-29', kind: 'typical', high: 17, low: 7, sunrise: '05:28' })
    expect(typicalReading([series(['2025-02-28'], { temperature_2m_max: [14] })], '2028-03-01', 'Kyoto')).toBeNull()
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
    expect(far.days['2027-04-12'][0]).toMatchObject({ kind: 'typical', high: 20, rainChance: 20 })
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

  it('clamps leap-day archive start_date and end_date in non-leap years', async () => {
    const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
    const expandRange = (from: string, to: string) => {
      const out: string[] = []
      for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
        out.push(new Date(t).toISOString().slice(0, 10))
      }
      return out
    }
    const runTrip = async (dates: [string, string, string]) => {
      const store = new Store(':memory:')
      const raw = sampleRaw()
      setCell(raw, 'Days', 'dy-0000', 'Date', '')
      setCell(raw, 'Days', 'dy-0001', 'Date', dates[0])
      setCell(raw, 'Days', 'dy-0002', 'Date', dates[1])
      setCell(raw, 'Days', 'dy-0003', 'Date', dates[2])
      setCell(raw, 'Days', 'dy-0004', 'Date', '')
      const d = buildDoc('leap', '', raw, '2027-01-01T00:00:00Z')
      store.putTrip('leap', d.settings, d.tabs, '2027-01-01T00:00:00Z')
      const ranges: { start: string; end: string }[] = []
      const fake = async (url: string) => {
        const q = new URL(url).searchParams
        const start = q.get('start_date')!
        const end = q.get('end_date')!
        for (const iso of [start, end]) {
          if (iso.endsWith('-02-29') && !isLeap(Number(iso.slice(0, 4)))) throw new Error(`weather 400: ${iso}`)
        }
        ranges.push({ start, end })
        const days = expandRange(start, end)
        const n = q.get('latitude')!.split(',').length
        const one = {
          daily: series(days, {
            temperature_2m_max: days.map((day) => (day.endsWith('-02-29') ? 22 : 12)),
            temperature_2m_min: days.map(() => 5),
            precipitation_sum: days.map((day) => (day.endsWith('-02-29') ? 4 : 0)),
          }),
        }
        return n === 1 ? one : Array(n).fill(one)
      }
      const w = (await new WeatherService(store, fake).refresh('leap', Date.parse('2026-11-08T01:00:00Z')))!
      return { w, ranges }
    }

    // The range reaches a week past each end of the trip, and either end can land on 29 February.
    const startOnLeap = await runTrip(['2028-03-07', '2028-03-08', '2028-03-09'])
    expect(startOnLeap.ranges).toContainEqual({ start: '2024-02-29', end: '2024-03-16' })
    expect(startOnLeap.ranges).toContainEqual({ start: '2025-02-28', end: '2025-03-16' })
    expect(startOnLeap.w.days['2028-03-07'][0]).toMatchObject({ kind: 'typical' })

    const endOnLeap = await runTrip(['2028-02-20', '2028-02-21', '2028-02-22'])
    expect(endOnLeap.ranges).toContainEqual({ start: '2024-02-13', end: '2024-02-29' })
    expect(endOnLeap.ranges).toContainEqual({ start: '2025-02-13', end: '2025-02-28' })
    expect(endOnLeap.w.days['2028-02-22'][0]).toMatchObject({ kind: 'typical' })
  })

  it('never asks the archive for days it does not have yet', async () => {
    const { service, urls } = setup()
    await service.refresh('sample', Date.parse('2027-03-01T01:00:00Z'))
    const ends = urls.filter((u) => u.includes('archive')).map((u) => new URL(u).searchParams.get('end_date')!)
    expect(ends).toHaveLength(10)
    expect(ends.every((d) => d <= '2027-02-23')).toBe(true)
  })

  it('waits and asks again when Open-Meteo says it is busy', async () => {
    vi.useFakeTimers()
    let calls = 0
    vi.stubGlobal('fetch', async () => (++calls === 1 ? { ok: false, status: 429, json: async () => ({}) } : { ok: false, status: 503, json: async () => ({}) }))
    try {
      const { store } = setup()
      const done = expect(new WeatherService(store).refresh('sample', Date.parse('2027-04-05T01:00:00Z'))).rejects.toThrow('HTTP 503')
      await vi.advanceTimersByTimeAsync(61_000)
      await done
      expect(calls).toBe(2)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('names the Open-Meteo call that failed', async () => {
    expect(weatherSource('https://api.open-meteo.com/v1/forecast?x=1')).toBe('forecast')
    expect(weatherSource('https://archive-api.open-meteo.com/v1/archive?x=1')).toBe('archive')
    const { store } = setup()
    const fail = (status: number) => async () => ({ ok: false as const, status, json: async () => ({}) })
    vi.stubGlobal('fetch', fail(503))
    try {
      await expect(new WeatherService(store).refresh('sample', Date.parse('2027-04-05T01:00:00Z'))).rejects.toThrow('weather forecast HTTP 503')
    } finally {
      vi.unstubAllGlobals()
    }
    vi.stubGlobal('fetch', fail(502))
    try {
      await expect(new WeatherService(store).refresh('sample', Date.parse('2026-11-08T01:00:00Z'))).rejects.toThrow('weather archive HTTP 502')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('names the trip when a background refresh fails', async () => {
    const { store } = setup()
    const service = new WeatherService(store, async () => { throw new Error('open-meteo down') })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const stop = service.start(60_000)
      await vi.waitFor(() => expect(spy).toHaveBeenCalledWith('weather', 'sample', 'refresh failed:', 'open-meteo down'))
      stop()
    } finally {
      spy.mockRestore()
    }
  })
})

describe('temperatures in a written note', () => {
  it("follow the reader's unit, and leave everything else alone", () => {
    expect(tempsIn('About 8°C at 10 AM, and it has been below 0°C.', 'F')).toBe('About 46° at 10 AM, and it has been below 32°.')
    expect(tempsIn('Cave water is 10 to 14°C.', 'F')).toBe('Cave water is 50 to 57°.')
    expect(tempsIn('Cave water is 10 to 14°C.', 'C')).toBe('Cave water is 10 to 14°.')
    expect(tempsIn('SPF 50, all 5 days', 'F')).toBe('SPF 50, all 5 days')
  })
})
