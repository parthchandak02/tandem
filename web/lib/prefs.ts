// Small choices kept on this device. They live in localStorage because the map reads them before
// anything else has loaded.
import { VIEW } from './view'

export type Basemap = 'map' | 'aerial' | 'topo'
export interface MapView {
  lng: number
  lat: number
  zoom: number
  day: number | null
}

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))

/** On unless someone turns it off in the profile. */
export const rememberMap = () => read('rememberMap', true)
export const setRememberMap = (on: boolean) => {
  write('rememberMap', on)
  if (!on) localStorage.removeItem('mapView')
}
export const savedView = (): MapView | null => (rememberMap() ? read<MapView | null>('mapView', null) : null)
export const saveView = (view: MapView) => rememberMap() && write('mapView', view)

export const basemap = () => read<Basemap>('basemap', 'map')
export const setBasemap = (b: Basemap) => write('basemap', b)

/** The free LINZ key for aerial photos, from the server, kept for when there's no signal. */
export const linzKey = () => read<string>('linzKey', '')
export async function loadLinzKey(): Promise<string> {
  try {
    const res = await fetch('/api/map-config')
    if (res.ok) write('linzKey', ((await res.json()) as { linzKey?: string }).linzKey ?? '')
  } catch {
    // No signal: keep the last one.
  }
  return linzKey()
}

/** Fahrenheit by default, like money shown in dollars first. */
export const tempUnit = () => read<'F' | 'C'>('tempUnit', 'F')
export const setTempUnit = (u: 'F' | 'C') => write('tempUnit', u)

/** The welcome tour shows once per device. */
export const seenIntro = () => read('seenIntro', false)
export const setSeenIntro = () => write('seenIntro', true)

const RECENT = 6
/** The last few searches someone picked a result from, newest first. */
export const recentSearches = () => read<string[]>('recentSearches', [])
export function rememberSearch(query: string) {
  const q = query.trim()
  if (!q) return
  try {
    write('recentSearches', [q, ...recentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, RECENT))
  } catch {
    // A full or blocked storage only loses the history.
  }
}
export const clearSearches = () => localStorage.removeItem('recentSearches')

/** How the Plan tab draws a day: a list of cards, or a calendar sized by time. */
export type PlanView = 'list' | 'calendar'
export const planView = (): PlanView => (read<string>('planView', 'list') === 'calendar' ? 'calendar' : 'list')
export const setPlanView = (v: PlanView) => {
  try { write('planView', v) } catch { /* private mode: the choice lasts this visit only */ }
}
