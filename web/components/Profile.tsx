// Who's on this phone, their trips and how the app looks. Opens from the initial at the top of every screen.
import { useEffect, useState } from 'react'
import { agoLabel, dayLabel } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import type { TripChoice } from '../lib/sync'
import { mapState, type MapState } from '../lib/offlineMap'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { rememberMap, setRememberMap } from '../lib/prefs'
import { Icon } from './Icon'

declare const __BUILT__: string

const CONNECTOR = 'https://tandem.parthchandak.info/mcp'
const THEMES: [Theme, string][] = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]
const section = 'border-t-2 border-dashed border-line py-4'
const label = 'font-hand mb-2 text-teal'
const link = 'press flex min-h-11 items-center justify-between rounded-xl bg-paper px-3 font-semibold'

export function Profile({ trip, trips, who, synced, onClose, onTrip, onSwitch }: { trip: Trip; trips: TripChoice[]; who: string; synced: string | null; onClose: () => void; onTrip: (id: string) => void; onSwitch: () => void }) {
  const [map, setMap] = useState<MapState | null>(null)
  const [copied, setCopied] = useState(false)
  const [remember, setRemember] = useState(rememberMap)
  useEffect(() => void mapState().then(setMap), [])
  const go = (hash: string) => {
    location.hash = hash
    onClose()
  }
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:items-end md:justify-start" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Profile" onClick={(e) => e.stopPropagation()} className="sheet pb-safe scroller max-h-[88dvh] w-full max-w-xl rounded-t-sheet bg-card px-5 pt-4 md:m-3 md:max-h-[calc(100dvh-24px)] md:w-96 md:rounded-sheet">
        <div className="flex items-center justify-between pb-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">{who}</h2>
            <button onClick={onSwitch} className="press min-h-8 text-sm font-bold text-teal">Not you? Switch</button>
          </div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 items-center justify-center"><Icon name="close" size={20} /></button>
        </div>

        <section aria-label="Trips" className={section}>
          <h3 className={label}>Trips</h3>
          <ul className="grid gap-2">
            {trips.map((t) => (
              <li key={t.id}>
                <button onClick={() => { onTrip(t.id); onClose() }} aria-current={t.id === trip.id ? 'true' : undefined} className={`press flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left ${t.id === trip.id ? 'bg-teal text-on-teal' : 'bg-paper'}`}>
                  <span className="min-w-0"><span className="block truncate font-bold">{t.name}</span><span className="block text-[13px] font-semibold opacity-80">{t.startDate && t.endDate ? `${dayLabel(t.startDate)} to ${dayLabel(t.endDate)}` : ''}</span></span>
                  {t.id === trip.id && <Icon name="check" size={18} />}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">To start a new trip, ask Claude to plan it in Tandem.</p>
        </section>

        <section aria-label="Map" className={section}>
          <h3 className={label}>Map</h3>
          <label className="flex min-h-11 items-center justify-between gap-3 font-semibold">
            Open the map where I left it
            <input type="checkbox" checked={remember} onChange={(e) => { setRememberMap(e.target.checked); setRemember(e.target.checked) }} className="size-6 accent-[var(--teal)]" />
          </label>
        </section>

        <section aria-label="Appearance" className={section}>
          <h3 className={label}>Appearance</h3>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-paper p-1">
            {THEMES.map(([value, name]) => <button key={value} onClick={() => value !== getTheme() && setTheme(value)} aria-pressed={value === getTheme()} className={`press min-h-10 rounded-lg text-sm font-bold ${value === getTheme() ? 'bg-teal text-on-teal' : 'text-muted'}`}>{name}</button>)}
          </div>
          <p className="mt-2 text-sm text-muted">Auto follows this device.</p>
        </section>

        <section aria-label="This trip" className={section}>
          <h3 className={label}>This trip</h3>
          <div className="grid gap-2">
            <button onClick={() => go('Lists/Checklist')} className={link}>Checklist</button>
            <button onClick={() => go('Lists/Bookings')} className={link}>Bookings</button>
            <button onClick={() => go('Lists/Ideas')} className={link}>Ideas</button>
          </div>
        </section>

        <section aria-label="Offline map" className={section}>
          <h3 className={label}>Offline map</h3>
          <p className="text-[15px] font-medium">{map?.saved ? `Saved on this device, ${Math.round(map.bytes / 1_000_000)} MB.` : 'Not saved on this device. You still get towns and main roads with no signal.'}</p>
          {map && !map.saved && <button onClick={() => go('Map')} className="press mt-1 min-h-11 text-sm font-bold text-teal">Go to the map to save it</button>}
        </section>

        <section aria-label="Claude" className={section}>
          <h3 className={label}>Plan with Claude</h3>
          <p className="text-sm text-muted">Add this address as a custom connector in Claude.</p>
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(CONNECTOR)
              setCopied(true)
            }}
            className="press mt-1 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 text-left text-sm font-semibold"
          >
            <span className="min-w-0 truncate">{CONNECTOR}</span><span className="shrink-0 font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </section>

        <p className="border-t-2 border-dashed border-line py-4 text-center text-xs font-semibold text-muted">{agoLabel(synced, Date.now())}. Tandem, built {__BUILT__}</p>
      </div>
    </div>
  )
}
