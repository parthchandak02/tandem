// What each traveller has packed, kept on this phone: packing happens at one suitcase, so it
// doesn't need to sync, and it never changes the trip.
import { useCallback, useState } from 'react'
import { browserStorage } from './storage'

const key = (trip: string, who: string) => `packed:${trip}:${who}`
const read = (k: string): string[] => {
  try {
    const v = JSON.parse(browserStorage()?.getItem(k) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function usePacked(trip: string, who: string) {
  const k = key(trip, who)
  const [all, setAll] = useState<Record<string, string[]>>({})
  const packed = all[k] ?? read(k)
  const toggle = useCallback((piece: string) => {
    const now = read(k)
    const next = now.includes(piece) ? now.filter((p) => p !== piece) : [...now, piece]
    try { browserStorage()?.setItem(k, JSON.stringify(next)) } catch { /* private mode: lasts this visit */ }
    setAll((a) => ({ ...a, [k]: next }))
  }, [k])
  return [packed, toggle] as const
}
