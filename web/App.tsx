import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { autoMode, type Mode } from '../shared/map'
import { agoLabel } from '../shared/time'
import type { Day, Item } from '../shared/trip'
import { db, getPref, setPref, type Conflict, type StoredDoc } from './lib/db'
import { addRow, listTrips, pickTrip, setCell, startSync, type TripChoice } from './lib/sync'
import { useNet, useNow, useTrip } from './lib/useTrip'
import { Icon } from './components/Icon'
import { MapHome, type MapActions } from './screens/MapHome'
import { Today } from './screens/Today'
import { Trip } from './screens/Trip'

// Each mode shows three tabs. All stay mounted, so a link or a mode flip never loses your place.
const TABS = ['Map', 'Plan', 'Money', 'Today', 'Wallet']
const MODE_TABS: Record<Mode, string[]> = { plan: ['Map', 'Plan', 'Money'], trip: ['Map', 'Today', 'Wallet'] }
const ICONS: Record<string, string> = { Map: 'map', Plan: 'plan', Money: 'money', Today: 'today', Wallet: 'wallet' }
const tabFromHash = () => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'Map')

function SyncPill({ synced, queued }: { synced: string | null; queued: number }) {
  const net = useNet()
  const text = net === 'password' ? 'Password needed' : net === 'offline' ? 'Offline' : agoLabel(synced, Date.now())
  const dot = net === 'online' ? '#3fb37f' : net === 'offline' ? '#ffb020' : '#e5482d'
  const body = (
    <>
      <span className="size-2 rounded-full" style={{ background: dot }} />
      {text}
      {queued > 0 ? `, ${queued} to send` : ''}
    </>
  )
  const style = 'glass flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-ink'
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-20 mx-auto flex max-w-xl justify-end px-3 md:max-w-none">
      <div className="pointer-events-auto mt-2">
        {net === 'password' ? <a href="/" className={style}>{body}</a> : <p className={style}>{body}</p>}
      </div>
    </div>
  )
}

function ConflictBanner({ conflict, doc, who }: { conflict: Conflict; doc: StoredDoc; who: string }) {
  const c = conflict.change
  if (c.op !== 'set') return null
  const person = conflict.by || 'Someone'
  const theirs = person === who ? 'that' : `${person}'s`
  const keep = () => void db.conflicts.delete(conflict.id)
  const mine = async () => {
    await db.conflicts.delete(conflict.id)
    await setCell(doc, c.tab, c.rowId, c.column, c.newValue)
  }
  return (
    <div role="status" className="enter shadow-card mx-3 mb-2 rounded-2xl border-2 border-hot bg-card p-3 text-sm font-semibold">
      <p>
        {person === who ? 'Your other phone' : person} changed {c.column} to {conflict.current || 'blank'}. You wrote {c.newValue || 'blank'}.
      </p>
      <div className="mt-2 flex gap-2">
        <button onClick={keep} className="press min-h-11 flex-1 rounded-xl border-2 border-line font-bold">Keep {theirs}</button>
        <button onClick={() => void mine()} className="press min-h-11 flex-1 rounded-xl bg-hot font-bold text-white">Use mine</button>
      </div>
    </div>
  )
}

function Soon({ name }: { name: string }) {
  return (
    <main className="pt-safe px-5">
      <h1 className="mt-4 text-[44px] leading-none font-extrabold tracking-tight">{name}</h1>
      <p className="font-hand mt-2 text-3xl text-teal">coming soon</p>
    </main>
  )
}

function WhoPicker({ names, onPick }: { names: string[]; onPick: (n: string) => void }) {
  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col justify-center gap-3 px-8">
      <h1 className="text-[40px] leading-[1.02] font-extrabold tracking-tight">Who's on this phone?</h1>
      <p className="font-medium text-muted">Your name shows on the edits you make.</p>
      {names.map((n) => (
        <button key={n} onClick={() => onPick(n)} className="press min-h-14 rounded-2xl bg-hot text-lg font-bold text-white">
          {n}
        </button>
      ))}
    </main>
  )
}

export function App() {
  const [tripId, setTripId] = useState<string | null>(null)
  const [who, setWho] = useState<string | null | undefined>(undefined)
  const { trip, doc, queued } = useTrip(tripId)
  const now = useNow()
  const conflicts = useLiveQuery(() => db.conflicts.toArray(), [])
  const [tab, setTab] = useState(tabFromHash)
  const [chosen, setChosen] = useState<Mode | null | undefined>(undefined)
  const [trips, setTrips] = useState<TripChoice[]>([])

  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    void getPref('who').then(setWho)
    void getPref('mode').then((m) => setChosen((m as Mode) || null))
    void pickTrip().then(setTripId)
    void listTrips().then(setTrips)
  }, [])

  useEffect(() => (tripId ? startSync(tripId) : undefined), [tripId])

  // Warm the photo cache so every day has its picture offline.
  useEffect(() => {
    for (const d of trip?.days ?? []) if (d.photo) new Image().src = d.photo
  }, [trip?.days])

  if (!trip || !doc || who === undefined || chosen === undefined) {
    return (
      <main className="flex h-full flex-col justify-end bg-gradient-to-br from-photo-a to-photo-b p-8 pb-24 text-white">
        <p className="text-5xl font-extrabold tracking-tight">Tandem</p>
        <p className="font-hand mt-1 text-3xl">packing your trip...</p>
      </main>
    )
  }
  if (!who || !trip.travellers.includes(who)) {
    return (
      <WhoPicker
        names={trip.travellers}
        onPick={(n) => {
          void setPref('who', n).then(() => setWho(n))
        }}
      />
    )
  }

  const tick = (item: Item) => void setCell(doc, 'Itinerary', item.id, 'Done', item.done ? 'FALSE' : 'TRUE')
  const edit = (item: Item, column: string, value: string) => void setCell(doc, 'Itinerary', item.id, column, value)
  const add = (day: Day, plan: string) =>
    void addRow(doc.tripId, 'Itinerary', { Day: String(day.day), Date: day.date, Plan: plan, Kind: 'Activity', Status: 'No booking', Done: 'FALSE' })
  const swap = (item: Item) => {
    void setCell(doc, 'Itinerary', item.id, 'Plan', item.planB)
    void setCell(doc, 'Itinerary', item.id, 'Plan B', item.plan)
    void setCell(doc, 'Itinerary', item.id, 'Status', 'Verify')
  }
  const auto = autoMode(trip, now)
  const mode = chosen ?? auto
  // Choosing what the date already says clears the choice, so Trip mode still starts by itself.
  const pickMode = (m: Mode) => {
    const keep = m === auto ? null : m
    setChosen(keep)
    void setPref('mode', keep ?? '')
    if (!MODE_TABS[m].includes(tab)) location.hash = 'Map'
  }
  const actions: MapActions = {
    onTick: tick,
    onEdit: edit,
    onSwap: swap,
    onBooked: (b) => void setCell(doc, 'Bookings', b.id, 'Booked', b.booked ? 'FALSE' : 'TRUE'),
    onChecklist: (c) => void setCell(doc, 'Checklist', c.id, 'Done', c.done ? 'FALSE' : 'TRUE'),
    onPlace: (place, cells) => {
      for (const [column, value] of Object.entries(cells)) void setCell(doc, 'Places', place.id, column, value)
    },
  }

  return (
    <div className="relative mx-auto flex h-full max-w-xl flex-col md:max-w-none md:flex-row">
      <SyncPill synced={doc.fetchedAt} queued={queued} />
      {conflicts?.length ? (
        <div className="pt-safe absolute inset-x-0 top-0 z-40 pt-10">
          {conflicts.map((c) => <ConflictBanner key={c.id} conflict={c} doc={doc} who={who} />)}
        </div>
      ) : null}
      {/* Tabs stay mounted, so each keeps its scroll position like a native app. */}
      {TABS.map((t) => (
        <div key={t} hidden={t !== tab} className="min-h-0 min-w-0 flex-1">
          {t === 'Map' && <MapHome trip={trip} now={now} trips={trips} onTrip={(id) => { void setPref('trip', id); setTripId(id) }} mode={mode} onMode={pickMode} actions={actions} visible={tab === 'Map'} />}
          {t === 'Today' && <Today trip={trip} now={now} actions={actions} />}
          {t === 'Plan' && <Trip trip={trip} now={now} onTick={tick} onEdit={edit} onAdd={add} onSwap={swap} visible={tab === 'Plan'} />}
          {(t === 'Money' || t === 'Wallet') && <Soon name={t} />}
        </div>
      ))}
      {/* A bottom bar on a phone, a rail down the side on a wide screen. */}
      <nav aria-label="Main" className="glass pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line md:static md:order-first md:w-20 md:shrink-0 md:border-t-0 md:border-r">
        <ul className="mx-auto flex max-w-xl md:flex-col md:pt-3">
          {MODE_TABS[mode].map((t) => (
            <li key={t} className="flex-1 md:flex-none">
              <a
                href={`#${t}`}
                aria-current={t === tab ? 'page' : undefined}
                className={`press flex h-[54px] md:h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${t === tab ? 'text-hot' : 'text-muted'}`}
              >
                <Icon name={ICONS[t]} size={23} />
                {t}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
