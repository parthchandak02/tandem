import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { choosePick } from '../shared/decide'
import { autoMode, type Mode } from '../shared/map'
import type { Pass } from '../shared/wallet'
import { agoLabel } from '../shared/time'
import type { Day, Item } from '../shared/trip'
import { db, getPref, setPref, type Conflict, type StoredDoc } from './lib/db'
import { addRow, listTrips, pickTrip, setCell, startSync, type TripChoice } from './lib/sync'
import { useNet, useNow, useTrip } from './lib/useTrip'
import { useUpdate } from './lib/useUpdate'
import { Icon } from './components/Icon'
import { Profile } from './components/Profile'
import { MapHome, type MapActions } from './screens/MapHome'
import { Today } from './screens/Today'
import { Lists, SEGMENTS, type ListActions, type Segment } from './screens/Lists'
import { Money } from './screens/Money'
import { Trip } from './screens/Trip'
import { Wallet } from './screens/Wallet'

// Each mode shows its own tabs. All stay mounted, so a link or a mode flip never loses your place.
const TABS = ['Map', 'Plan', 'Lists', 'Money', 'Today', 'Wallet']
const MODE_TABS: Record<Mode, string[]> = { plan: ['Map', 'Plan', 'Lists', 'Money'], trip: ['Map', 'Today', 'Wallet', 'Money'] }
const ICONS: Record<string, string> = { Map: 'map', Plan: 'plan', Lists: 'stays', Money: 'money', Today: 'today', Wallet: 'wallet' }
const LABELS: Record<string, string> = { Lists: 'To do' }
const tabFromHash = () => {
  const tab = location.hash.slice(1).split('/')[0]
  return TABS.includes(tab) ? tab : 'Map'
}
const segmentFromHash = (): Segment => {
  const part = location.hash.split('/')[1] as Segment
  return SEGMENTS.includes(part) ? part : 'Stays'
}

function SyncPill({ synced, queued, onUpdate, who, onProfile }: { synced: string | null; queued: number; onUpdate: (() => void) | null; who: string; onProfile: () => void }) {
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
      <div className="pointer-events-auto mt-2 flex items-center gap-1.5">
        {net === 'online' && onUpdate ? (
          <button onClick={onUpdate} className={`${style} press`}>
            <span className="size-2 animate-pulse rounded-full bg-sun" />
            New version: Reload
          </button>
        ) : net === 'password' ? <a href="/" className={style}>{body}</a> : <p className={style}>{body}</p>}
        <button onClick={onProfile} aria-label="Profile" className="press glass flex size-7 items-center justify-center rounded-full text-xs font-extrabold text-ink">{who.slice(0, 1)}</button>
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
  const [focus, setFocus] = useState<string | null>(null)
  const update = useUpdate()
  const [tripId, setTripId] = useState<string | null>(null)
  const [who, setWho] = useState<string | null | undefined>(undefined)
  const { trip, doc, queued } = useTrip(tripId)
  const now = useNow()
  const conflicts = useLiveQuery(() => db.conflicts.toArray(), [])
  const [tab, setTab] = useState(tabFromHash)
  const [segment, setSegment] = useState(segmentFromHash)
  const [profile, setProfile] = useState(false)
  const [chosen, setChosen] = useState<Mode | null | undefined>(undefined)
  const [trips, setTrips] = useState<TripChoice[]>([])

  useEffect(() => {
    const onHash = () => {
      setTab(tabFromHash())
      setSegment(segmentFromHash())
    }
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

  const lists: ListActions = {
    onBooked: actions.onBooked,
    onChecklist: actions.onChecklist,
    onConfirm: (b, code) => void setCell(doc, 'Bookings', b.id, 'Confirmation', code),
    onAddChecklist: (task, category) => void addRow(doc.tripId, 'Checklist', { Task: task, Category: category, Done: 'FALSE' }),
    onIdeaToDay: (wish, day) => {
      const target = trip.days.find((d) => d.day === day)
      if (target) add(target, wish.wish)
      void setCell(doc, 'Wishlist', wish.id, 'In plan', 'In plan')
    },
    onLike: (stay) => {
      // One like per stop, so liking a stay takes yours off the others.
      for (const s of trip.stays.filter((x) => x.base === stay.base)) {
        const had = s.votes.includes(who)
        const want = s.id === stay.id && !had
        if (had !== want) void setCell(doc, 'Stays', s.id, 'Votes', (want ? [...s.votes, who] : s.votes.filter((v) => v !== who)).join(', '))
      }
    },
    onChoose: (stay) => {
      for (const e of choosePick(trip, stay)) void setCell(doc, e.tab, e.rowId, e.column, e.value)
    },
    onShow: (placeId) => {
      setFocus(placeId)
      location.hash = 'Map'
    },
  }
  const confirm = (pass: Pass, code: string) => {
    if (pass.bookingId) {
      void setCell(doc, 'Bookings', pass.bookingId, 'Confirmation', code)
      void setCell(doc, 'Bookings', pass.bookingId, 'Booked', 'TRUE')
    } else if (pass.flightId) void setCell(doc, 'Flights', pass.flightId, 'Confirmation', code)
  }

  return (
    <div className="relative mx-auto flex h-full max-w-xl flex-col md:max-w-none md:flex-row">
      <SyncPill synced={doc.fetchedAt} queued={queued} onUpdate={update} who={who} onProfile={() => setProfile(true)} />
      {profile && (
        <Profile
          trip={trip}
          trips={trips}
          who={who}
          onClose={() => setProfile(false)}
          onTrip={(id) => { void setPref('trip', id); setTripId(id) }}
          onSwitch={() => { setProfile(false); void setPref('who', '').then(() => setWho('')) }}
        />
      )}
      {conflicts?.length ? (
        <div className="pt-safe absolute inset-x-0 top-0 z-40 pt-10">
          {conflicts.map((c) => <ConflictBanner key={c.id} conflict={c} doc={doc} who={who} />)}
        </div>
      ) : null}
      {/* Tabs stay mounted, so each keeps its scroll position like a native app. */}
      {TABS.map((t) => (
        <div key={t} hidden={t !== tab} className="min-h-0 min-w-0 flex-1">
          {t === 'Map' && <MapHome trip={trip} now={now} trips={trips} onTrip={(id) => { void setPref('trip', id); setTripId(id) }} mode={mode} onMode={pickMode} actions={actions} visible={tab === 'Map'} focus={focus} onFocused={() => setFocus(null)} />}
          {t === 'Today' && <Today trip={trip} now={now} actions={actions} />}
          {t === 'Plan' && <Trip trip={trip} now={now} onTick={tick} onEdit={edit} onAdd={add} onSwap={swap} visible={tab === 'Plan'} />}
          {t === 'Lists' && <Lists trip={trip} who={who} now={now} segment={segment} actions={lists} />}
          {t === 'Money' && <Money trip={trip} who={who} now={now} onAdd={(e) => void addRow(doc.tripId, 'Expenses', e)} />}
          {t === 'Wallet' && <Wallet trip={trip} onConfirm={confirm} />}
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
                {LABELS[t] ?? t}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
