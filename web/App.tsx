import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { agoLabel } from '../shared/time'
import type { Day, Item } from '../shared/trip'
import { db, getPref, setPref, type Conflict, type StoredDoc } from './lib/db'
import { addRow, pickTrip, setCell, startSync } from './lib/sync'
import { useNet, useNow, useTrip } from './lib/useTrip'
import { Today } from './screens/Today'
import { Trip } from './screens/Trip'

const TABS = ['Today', 'Trip', 'Bookings', 'Stays', 'More']

function StatusBar({ synced, queued }: { synced: string | null; queued: number }) {
  const net = useNet()
  const text =
    net === 'password' ? 'Password needed to sync' : net === 'offline' ? 'Offline' : agoLabel(synced, Date.now())
  return (
    <div className="safe-top sticky top-0 z-20 bg-paper/95">
      <div className="flex h-9 items-center justify-between px-5 text-xs text-muted">
        <span className="font-serif text-sm text-ink">Tandem</span>
        <span>
          {net === 'password' ? (
            <a className="font-medium text-warn underline" href="/">{text}</a>
          ) : (
            text
          )}
          {queued > 0 ? `, ${queued} to send` : ''}
        </span>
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
    <div role="status" className="mx-5 mb-3 rounded-xl border border-line bg-card p-3 text-sm">
      <p>
        {person === who ? 'Your other phone' : person} changed {c.column} to {conflict.current || 'blank'}. You wrote {c.newValue || 'blank'}.
      </p>
      <div className="mt-2 flex gap-2">
        <button onClick={keep} className="min-h-10 flex-1 rounded-lg border border-line font-medium">Keep {theirs}</button>
        <button onClick={() => void mine()} className="min-h-10 flex-1 rounded-lg bg-accent font-medium text-on-accent">Use mine</button>
      </div>
    </div>
  )
}

function Soon({ name }: { name: string }) {
  return (
    <main className="px-5 pt-6">
      <h1 className="font-serif text-3xl">{name}</h1>
      <p className="mt-2 text-muted">Not built yet.</p>
    </main>
  )
}

function WhoPicker({ names, onPick }: { names: string[]; onPick: (n: string) => void }) {
  return (
    <main className="flex min-h-dvh flex-col justify-center gap-3 px-8">
      <h1 className="font-serif text-3xl">Who's using this phone?</h1>
      <p className="text-muted">Your name shows on the edits you make.</p>
      {names.map((n) => (
        <button key={n} onClick={() => onPick(n)} className="min-h-12 rounded-xl bg-accent font-medium text-on-accent">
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
  const [tab, setTab] = useState(() => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'Today'))

  useEffect(() => {
    const onHash = () => setTab(TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'Today')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    void getPref('who').then(setWho)
    void pickTrip().then(setTripId)
  }, [])

  useEffect(() => (tripId ? startSync(tripId) : undefined), [tripId])

  if (!trip || !doc || who === undefined) {
    return <main className="p-8 text-muted">Loading your trip...</main>
  }
  if (!who) {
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

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-20">
      <StatusBar synced={doc.fetchedAt} queued={queued} />
      {conflicts?.map((c) => <ConflictBanner key={c.id} conflict={c} doc={doc} who={who} />)}
      {tab === 'Today' && <Today trip={trip} now={now} onTick={tick} onEdit={edit} />}
      {tab === 'Trip' && <Trip trip={trip} now={now} onTick={tick} onEdit={edit} onAdd={add} />}
      {tab !== 'Today' && tab !== 'Trip' && <Soon name={tab} />}
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card">
        <ul className="mx-auto flex max-w-xl">
          {TABS.map((t) => (
            <li key={t} className="flex-1">
              <a
                href={`#${t}`}
                aria-current={t === tab ? 'page' : undefined}
                className={`flex h-14 items-center justify-center text-[13px] ${t === tab ? 'font-semibold text-accent' : 'text-muted'}`}
              >
                {t}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
