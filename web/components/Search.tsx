// One box that finds anything in the trip, plus new places from the map.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { marks, search, type Hit, type Spot } from '../../shared/search'
import type { Trip } from '../../shared/trip'
import { clearSearches, recentSearches, rememberSearch } from '../lib/prefs'
import { Icon } from './Icon'
import { PLAN_ICON } from './ItemRow'
import { KIND_ICON } from './OptionCard'

const SEARCH_WAIT_MS = 350
/** Rows a group shows before its "All" button. */
const PER_GROUP = 4
const NEW_PLACE = 'New place'

export type SearchLook = 'list' | 'top' | 'spotlight'

const GROUP_ICON: Record<string, string> = {
  Days: 'plan', Plan: 'flag', Stays: 'stays', Bookings: 'bookings', Flights: 'plane', Places: 'pin', Checklist: 'todo',
  Ideas: 'spark', Spending: 'money', Documents: 'doc', Deleted: 'undo', [NEW_PLACE]: 'plus',
}
const iconFor = (h: Hit) => (h.kind && (PLAN_ICON[h.kind] ?? KIND_ICON[h.kind])) || GROUP_ICON[h.group] || 'flag'

/** The typed words in bold, by the same rule search matched them. */
function Marked({ text, query }: { text: string; query: string }) {
  const on = new Array<boolean>(text.length).fill(false)
  for (const [a, b] of marks(text, query)) on.fill(true, a, b)
  const parts: ReactNode[] = []
  for (let i = 0; i < text.length;) {
    let j = i
    while (j < text.length && on[j] === on[i]) j++
    parts.push(on[i] ? <mark key={i} className="bg-transparent font-extrabold text-ink">{text.slice(i, j)}</mark> : text.slice(i, j))
    i = j
  }
  return <>{parts}</>
}

function useSpots(trip: Trip, query: string): Hit[] {
  const [spots, setSpots] = useState<Hit[]>([])
  // New places come from OpenStreetMap's free Photon search, leaning towards the trip's area.
  useEffect(() => {
    const q = query.trim()
    if (q.length < 3 || !navigator.onLine) return setSpots([])
    const near = trip.places.length ? trip.places.reduce((a, p) => ({ lat: a.lat + p.lat / trip.places.length, lng: a.lng + p.lng / trip.places.length }), { lat: 0, lng: 0 }) : null
    const stop = new AbortController()
    const timer = setTimeout(() => {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en${near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lng.toFixed(3)}` : ''}`
      fetch(url, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : { features: [] }))
        .then((data: { features: { properties: Record<string, string>; geometry: { coordinates: [number, number] } }[] }) =>
          setSpots(data.features.filter((f) => f.properties.name).map((f, i) => {
            const p = f.properties
            const spot: Spot = { name: p.name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], detail: [[p.housenumber, p.street].filter(Boolean).join(' '), p.city, p.country].filter(Boolean).join(', ') }
            return { key: `spot-${i}`, group: NEW_PLACE, title: spot.name, note: spot.detail, target: { to: 'spot', spot } }
          })),
        )
        .catch(() => {})
    }, SEARCH_WAIT_MS)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [query, trip.places])
  return spots
}

function Row({ hit, query, active, onPick, big = false }: { hit: Hit; query: string; active: boolean; onPick: () => void; big?: boolean }) {
  return (
    <button data-hit={hit.key} onClick={onPick} aria-current={active ? 'true' : undefined} className={`press flex w-full items-center gap-3 text-left ${big ? 'min-h-20 px-4 py-4' : 'min-h-14 px-4 py-2.5'} ${active ? 'bg-paper' : ''}`}>
      <span className={`flex shrink-0 items-center justify-center rounded-full border-2 ${big ? 'size-12 border-teal bg-teal text-on-teal' : 'size-9 border-line text-teal'}`}><Icon name={iconFor(hit)} size={big ? 24 : 18} /></span>
      <span className="min-w-0 flex-1">
        <span className={`block leading-snug font-semibold ${big ? 'text-lg' : ''}`}><Marked text={hit.title} query={query} /></span>
        <span className="block truncate text-[13px] font-semibold text-muted">{hit.note}</span>
        {hit.snippet && (
          <span className="flex items-center gap-1 text-[13px] text-muted">
            {hit.tone && <span className={hit.tone === 'pro' ? 'text-ok' : 'text-hot'}><Icon name={hit.tone === 'pro' ? 'plusc' : 'minus'} size={13} /><span className="sr-only">{hit.tone === 'pro' ? 'Pro: ' : 'Con: '}</span></span>}
            <span className="min-w-0 truncate"><Marked text={hit.snippet} query={query} /></span>
          </span>
        )}
      </span>
      {big && <Icon name="arrow" size={20} />}
    </button>
  )
}

export function Search({ trip, onPick, onClose, look = 'list' }: { trip: Trip; onPick: (hit: Hit) => void; onClose: () => void; look?: SearchLook }) {
  const [query, setQuery] = useState('')
  const [only, setOnly] = useState<string | null>(null)
  const [open, setOpen] = useState<string[]>([])
  const [at, setAt] = useState(0)
  const [recent, setRecent] = useState(recentSearches)
  const list = useRef<HTMLDivElement>(null)
  const found = useMemo(() => search(trip, query), [trip, query])
  const spots = useSpots(trip, query)
  const all = [...found, ...spots]
  const groups = [...new Set(all.map((h) => h.group))]
  const top = look === 'top' && !only ? found[0] : undefined
  const shown = groups
    .filter((g) => !only || g === only)
    .map((g) => {
      const hits = all.filter((h) => h.group === g && h !== top)
      const full = !!only || open.includes(g)
      return { group: g, hits: full ? hits : hits.slice(0, PER_GROUP), more: full ? 0 : Math.max(0, hits.length - PER_GROUP) }
    })
    .filter((g) => g.hits.length)
  // Arrow keys walk the results in the order they show; Enter opens the one marked.
  const order = [...(top ? [top] : []), ...shown.flatMap((g) => g.hits)]

  useEffect(() => setAt(0), [query, only])
  useEffect(() => {
    if (only && !groups.includes(only)) setOnly(null)
  }, [groups.join(), only]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    list.current?.querySelector(`[data-hit="${CSS.escape(order[at]?.key ?? '')}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (hit: Hit) => {
    rememberSearch(query)
    onPick(hit)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') setAt((n) => Math.min(n + 1, order.length - 1))
    else if (e.key === 'ArrowUp') setAt((n) => Math.max(n - 1, 0))
    else if (e.key === 'Enter' && order[at]) pick(order[at])
    else return
    e.preventDefault()
  }

  const spotlight = look === 'spotlight'
  const frame = spotlight
    ? 'fixed inset-0 z-40 flex flex-col bg-paper md:items-center md:bg-black/35 md:pt-[12vh] md:backdrop-blur-sm'
    : 'fixed inset-0 z-40 flex flex-col bg-paper'
  const panel = spotlight
    ? 'pt-safe flex min-h-0 w-full flex-1 flex-col md:pt-0 md:max-h-[70vh] md:max-w-2xl md:flex-none md:overflow-hidden md:rounded-card md:bg-paper md:shadow-2xl'
    : 'pt-safe flex min-h-0 w-full flex-1 flex-col'

  return (
    <div role="dialog" aria-modal="true" aria-label="Search" className={`enter ${frame}`} onClick={(e) => spotlight && e.target === e.currentTarget && onClose()}>
      <div className={panel} onKeyDown={onKey}>
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2 p-3">
          <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border-2 border-line bg-card px-3 focus-within:border-teal">
            <span className="text-muted"><Icon name="search" size={18} /></span>
            <input
              autoFocus value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search this trip" placeholder="Search this trip"
              autoComplete="off" enterKeyHint="search" role="combobox" aria-expanded={order.length > 0} aria-controls="search-results"
              aria-activedescendant={order[at] ? `hit-${order[at].key}` : undefined}
              className="min-w-0 flex-1 bg-transparent font-medium text-ink outline-none"
            />
            {query && <button onClick={() => setQuery('')} aria-label="Clear" className="press -mr-1 flex size-9 items-center justify-center text-muted"><Icon name="close" size={16} /></button>}
          </label>
          <button onClick={onClose} aria-label="Close" className="press flex size-12 shrink-0 items-center justify-center"><Icon name="close" size={22} /></button>
        </div>
        {groups.length > 1 && (
          <div role="radiogroup" aria-label="Show" className="pager mx-auto flex w-full max-w-2xl shrink-0 gap-2 overflow-x-auto px-3 pb-2">
            {[null, ...groups].map((g) => (
              <button key={g ?? 'all'} role="radio" aria-checked={only === g} onClick={() => setOnly(g)} className={`press flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold ${only === g ? 'bg-teal text-on-teal' : 'bg-card text-muted'}`}>
                {g && <Icon name={GROUP_ICON[g] ?? 'flag'} size={14} />}{g ?? 'All'}
                <span className="opacity-70">{g ? all.filter((h) => h.group === g).length : all.length}</span>
              </button>
            ))}
          </div>
        )}
        <div ref={list} id="search-results" className="scroller pb-safe mx-auto min-h-0 w-full max-w-2xl flex-1 px-3 pb-6">
          {query.trim() && !all.length && <p className="px-2 pt-6 text-center font-medium text-muted">Nothing found for "{query.trim()}"</p>}
          {!query.trim() && (recent.length ? (
            <section aria-label="Recent" className="pt-2">
              <h2 className="font-hand mb-1 flex items-center justify-between px-1 text-teal">Recent<button onClick={() => { clearSearches(); setRecent([]) }} className="press min-h-9 px-1 font-sans text-sm font-bold text-muted">Clear</button></h2>
              <div className="flex flex-wrap gap-2">
                {recent.map((r) => <button key={r} onClick={() => setQuery(r)} className="press flex min-h-10 items-center gap-1.5 rounded-full bg-card px-3.5 text-sm font-bold"><Icon name="undo" size={14} />{r}</button>)}
              </div>
            </section>
          ) : <p className="px-2 pt-6 text-center font-medium text-muted">Plans, stays, bookings, codes, notes, or a new place</p>)}
          {top && (
            <section aria-label="Top result" className="mb-4">
              <h2 className="font-hand mb-1 px-1 text-teal">Top result</h2>
              <div id={`hit-${top.key}`} className="shadow-card overflow-hidden rounded-card bg-card ring-2 ring-sun"><Row hit={top} query={query} active={order[at] === top} onPick={() => pick(top)} big /></div>
            </section>
          )}
          {shown.map(({ group, hits, more }) => (
            <section key={group} aria-label={group} className="mb-4">
              {!only && <h2 className="font-hand mb-1 flex items-center gap-1.5 px-1 text-teal">{group}</h2>}
              <ul className="shadow-card overflow-hidden rounded-card bg-card">
                {hits.map((h) => (
                  <li key={h.key} id={`hit-${h.key}`} className="border-b-2 border-dashed border-line last:border-b-0">
                    <Row hit={h} query={query} active={order[at] === h} onPick={() => pick(h)} />
                  </li>
                ))}
                {more > 0 && (
                  <li><button onClick={() => setOpen([...open, group])} className="press flex min-h-12 w-full items-center justify-center gap-1 text-sm font-bold text-teal">All {more + hits.length}<Icon name="chevron" size={16} /></button></li>
                )}
              </ul>
            </section>
          ))}
          {spotlight && order.length > 0 && <p className="hidden pt-1 text-center text-xs font-semibold text-muted md:block">↑ ↓ to move, Enter to open, Esc to close</p>}
        </div>
      </div>
    </div>
  )
}
