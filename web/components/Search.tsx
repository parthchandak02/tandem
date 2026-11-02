// One box that finds anything in the trip.
import { useEffect, useMemo, useState } from 'react'
import { search, type Hit } from '../../shared/search'
import type { Trip } from '../../shared/trip'
import { Icon } from './Icon'

export function Search({ trip, onPick, onClose }: { trip: Trip; onPick: (hit: Hit) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const hits = useMemo(() => search(trip, query), [trip, query])
  const groups = [...new Set(hits.map((h) => h.group))]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label="Search" className="enter pt-safe fixed inset-0 z-40 flex flex-col bg-paper">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-2 p-3">
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search this trip" placeholder="Search this trip" autoComplete="off" className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-card px-4 font-medium text-ink" />
        <button onClick={onClose} aria-label="Close" className="press flex size-12 shrink-0 items-center justify-center"><Icon name="close" size={22} /></button>
      </div>
      <div className="scroller pb-safe mx-auto min-h-0 w-full max-w-2xl flex-1 px-3 pb-6">
        {query.trim() && !hits.length && <p className="px-2 pt-6 text-center font-medium text-muted">Nothing found for "{query.trim()}"</p>}
        {!query.trim() && <p className="px-2 pt-6 text-center font-medium text-muted">Try a place, a stay, a booking or a flight number</p>}
        {groups.map((group) => (
          <section key={group} aria-label={group} className="mb-4">
            <h2 className="font-hand mb-1 px-1 text-teal">{group}</h2>
            <ul className="shadow-card rounded-card bg-card">
              {hits.filter((h) => h.group === group).map((h) => (
                <li key={h.key} className="border-b-2 border-dashed border-line last:border-b-0">
                  <button onClick={() => onPick(h)} className="press min-h-14 w-full px-4 py-2.5 text-left">
                    <span className="block leading-snug font-semibold">{h.title}</span>
                    <span className="block text-[13px] font-semibold text-muted">{h.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
