// The trip's weather, as the Mac mini last fetched it. Kept on the phone for no signal. The phone
// asks at most every few hours and the answer is usually "no change", so it costs next to nothing.
import { api } from './view'
import { browserStorage } from './storage'
import { createContext, useContext, useEffect, useState } from 'react'
import type { TempUnit, TripWeather } from '../../shared/weather'

const ASK_EVERY_MS = 3 * 60 * 60_000
const key = (tripId: string) => `weather:${tripId}`
const cached = (tripId: string): TripWeather | null => {
  try {
    return JSON.parse(browserStorage()?.getItem(key(tripId)) ?? 'null') as TripWeather | null
  } catch {
    return null
  }
}

export function useWeather(tripId: string): { weather: TripWeather | null; loading: boolean } {
  const [weather, setWeather] = useState(() => cached(tripId))
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let stop = false
    if (!tripId) return
    const ask = async () => {
      const storage = browserStorage()
      const last = Number(storage?.getItem(`${key(tripId)}:asked`) ?? 0)
      const saved = cached(tripId)
      if (saved && Date.now() - last < ASK_EVERY_MS) return
      setLoading(!saved)
      try {
        const res = await fetch(api(`/api/trips/${tripId}/weather`), { headers: saved ? { 'If-None-Match': `"${saved.fetchedAt}"` } : {}, credentials: 'same-origin' })
        storage?.setItem(`${key(tripId)}:asked`, String(Date.now()))
        if (res.ok && !stop) {
          const w = (await res.json()) as TripWeather
          storage?.setItem(key(tripId), JSON.stringify(w))
          setWeather(w)
        }
      } catch {
        // No signal: the saved copy stands.
      } finally {
        if (!stop) setLoading(false)
      }
    }
    setWeather(cached(tripId))
    void ask()
    const onShow = () => document.visibilityState === 'visible' && void ask()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      stop = true
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [tripId])
  return { weather, loading }
}

export interface WeatherState {
  weather: TripWeather | null
  loading: boolean
  unit: TempUnit
}
/** The trip's weather and the chosen units, for any screen that shows weather. */
export const WeatherContext = createContext<WeatherState>({ weather: null, loading: false, unit: 'F' })
export const useTripWeather = () => useContext(WeatherContext)
