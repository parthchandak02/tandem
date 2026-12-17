import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { overlay } from '../../shared/changes'
import { parseTrip, type Trip } from '../../shared/trip'
import { db, type StoredDoc } from './db'
import { netState, onNetState, type NetState } from './sync'

export function useTrip(tripId: string | null): { trip: Trip | null; doc: StoredDoc | null; queued: number } {
  const doc = useLiveQuery(() => (tripId ? db.docs.get(tripId) : undefined), [tripId])
  const outbox = useLiveQuery(() => db.outbox.orderBy('at').toArray(), [])
  const trip = useMemo(() => (doc ? parseTrip(overlay(doc, outbox ?? [])) : null), [doc, outbox])
  return { trip, doc: doc ?? null, queued: outbox?.length ?? 0 }
}

export function useNet(): NetState {
  const [state, setState] = useState(netState())
  useEffect(() => onNetState(() => setState(netState())), [])
  return state
}

/** Current time, refreshed each minute. `?now=2027-04-12T09:00:00Z` pins it for walkthroughs. */
export function useNow(): number {
  const pinned = new URLSearchParams(location.search).get('now')
  const [now, setNow] = useState(() => (pinned ? Date.parse(pinned) : Date.now()))
  useEffect(() => {
    if (pinned) return
    // Each tick draws the whole app again, so it ticks once a minute and not while the app is
    // in the background, then catches up as soon as it's back on screen.
    const tick = () => { if (!document.hidden) setNow(Date.now()) }
    const t = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [pinned])
  return now
}
