import { useEffect, useState } from 'react'
import { agoLabel } from '../shared/time'
import type { Item } from '../shared/trip'
import { getPref, setPref } from './lib/db'
import { pickTrip, setCell, startSync } from './lib/sync'
import { useNet, useNow, useTrip } from './lib/useTrip'
import { Today } from './screens/Today'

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

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-20">
      <StatusBar synced={doc.fetchedAt} queued={queued} />
      <Today trip={trip} now={now} onTick={tick} />
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card">
        <ul className="mx-auto flex max-w-xl">
          {TABS.map((t, i) => (
            <li key={t} className="flex-1">
              <span
                aria-current={i === 0 ? 'page' : undefined}
                className={`flex h-14 items-center justify-center text-[13px] ${i === 0 ? 'font-semibold text-accent' : 'text-muted'}`}
              >
                {t}
              </span>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
