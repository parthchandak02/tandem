// Who's on this phone, their trips and how the app looks. Opens from the initial at the top of every screen.
import { useEffect, useState } from 'react'
import { SIGN_OUT } from '../lib/view'
import { cacheDocFile, hasSavedDoc } from '../../shared/documents'
import { agoLabel, dayLabel } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { getReadiness, postReadiness, type TripChoice } from '../lib/sync'
import { mapState, type MapState } from '../lib/offlineMap'
import { pushState, type PushState } from '../lib/push'
import { isStandalone, otherPhoneReadiness, phoneReadiness, type ReadinessRowSummary, type ReadinessSummary } from '../lib/readiness'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { cardStyle, rememberMap, setCardStyle, setRememberMap } from '../lib/prefs'
import { usePeople } from '../lib/people'
import { blankPerson, DEFAULT_WEAR, type Person } from '../../shared/people'
import { Icon } from './Icon'
import { tripEvents, tripIcs } from '../../shared/ics'

declare const __BUILT__: string

/** The Claude connector lives on this same address. */
const connectorUrl = () => `${location.origin}/mcp`
const THEMES: [Theme, string][] = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]
const section = 'border-t-2 border-dashed border-line py-4'
/** A tiny day for the card style preview: a short drive, a long hike, lunch, an afternoon walk. */
const PREVIEW = [5, 16, 4, 11]

/** Which version each traveller's phone last ran, so one stuck on an old copy is easy to spot. */
function Phones() {
  const [list, setList] = useState<{ name: string; built: string; at: string }[]>([])
  useEffect(() => {
    void fetch('/api/clients', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then(setList)
      .catch(() => {})
  }, [])
  if (!list.length) return null
  return (
    <section aria-label="Phones" className={section}>
      <h3 className={label}>Phones</h3>
      <ul className="grid gap-1.5 text-sm">
        {list.map((p) => {
          const old = !!p.built && p.built < __BUILT__
          return (
            <li key={p.name} className="flex items-center justify-between gap-3">
              <span className="font-semibold">{p.name}</span>
              <span className={`text-right text-[13px] font-semibold ${old ? 'text-hot' : 'text-muted'}`}>
                {p.built ? `${old ? 'Old version, ' : ''}built ${p.built}${p.at ? `, seen ${agoLabel(p.at, Date.now()).replace(/^Synced /, '')}` : ''}` : 'Not seen yet'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
const label = 'font-hand mb-2 text-teal'
const link = 'press flex min-h-11 items-center justify-between rounded-xl bg-paper px-3 font-semibold'

function PromptButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { void navigator.clipboard?.writeText(text); setCopied(true) }} className="press flex w-full items-start gap-2 rounded-xl bg-paper px-3 py-2 text-left text-sm leading-snug font-semibold">
      <span className="min-w-0 flex-1">{text}</span><span className="shrink-0 text-xs font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/** The details Claude and the booking screens use: rental company, discount codes, memberships. */
/** How clothing suggestions are worded for this traveller: men's or women's cuts, and a style. */
function Clothes({ person, onSave }: { person: Person; onSave: (p: Person) => Promise<string | null> }) {
  const [error, setError] = useState('')
  const wear = person.wear ?? DEFAULT_WEAR
  const save = async (next: Partial<Person['wear']>) => setError((await onSave({ ...person, wear: { ...wear, ...next } })) ?? '')
  const pill = (on: boolean) => `press min-h-10 rounded-lg text-sm font-bold ${on ? 'bg-teal text-on-teal' : 'text-muted'}`
  return (
    <section aria-label="Clothes" className={section}>
      <h3 className={label}>Clothes</h3>
      <div role="radiogroup" aria-label="Cut" className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
        {(['mens', 'womens'] as const).map((c) => <button key={c} role="radio" aria-checked={wear.cut === c} onClick={() => void save({ cut: c })} className={pill(wear.cut === c)}>{c === 'mens' ? "Men's" : "Women's"}</button>)}
      </div>
      <div role="radiogroup" aria-label="Style" className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-paper p-1">
        {(['casual', 'smart', 'dressy'] as const).map((s) => <button key={s} role="radio" aria-checked={wear.style === s} onClick={() => void save({ style: s })} className={pill(wear.style === s)}>{s === 'casual' ? 'Casual' : s === 'smart' ? 'Smart casual' : 'Dressy'}</button>)}
      </div>
      {error && <p className="mt-2 text-sm font-semibold text-hot">{error}</p>}
    </section>
  )
}

function TravelDetails({ person, onSave }: { person: Person; onSave: (p: Person) => Promise<string | null> }) {
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const save = async (next: Person) => setError((await onSave(next)) ?? '')
  const field = 'min-h-11 w-full rounded-xl border-2 border-line bg-paper px-3 text-base font-medium text-ink'
  return (
    <section aria-label="Travel details" className={section}>
      <h3 className={label}>Travel details</h3>
      <label className="block text-sm text-muted">
        Rental car company
        <input key={person.rentalCar} defaultValue={person.rentalCar} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== person.rentalCar && void save({ ...person, rentalCar: e.target.value.trim() })} className={`mt-1 ${field}`} />
      </label>
      <p className="mt-3 text-sm text-muted">Discount codes and memberships</p>
      <ul className="mt-1 grid gap-2">
        {person.codes.map((c) => (
          <li key={c.id} className="flex items-center gap-2 rounded-xl bg-paper px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-muted">{c.label}</p>
              <p className="font-mono font-medium select-text">{c.code}</p>
              {c.notes && <p className="text-[13px] text-muted">{c.notes}</p>}
            </div>
            <button onClick={() => { void navigator.clipboard?.writeText(c.code); setCopied(c.id) }} className="press min-h-11 px-1 text-sm font-bold text-teal">{copied === c.id ? 'Copied' : 'Copy'}</button>
            <button onClick={() => void save({ ...person, codes: person.codes.filter((x) => x.id !== c.id) })} aria-label={`Remove ${c.label}`} className="press flex size-10 items-center justify-center text-muted"><Icon name="close" size={16} /></button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 grid gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const d = new FormData(form)
          void save({ ...person, codes: [...person.codes, { id: `code-${Date.now().toString(36)}`, label: String(d.get('label')).trim(), code: String(d.get('code')).trim(), notes: String(d.get('notes')).trim() }] }).then(() => form.reset())
        }}
      >
        <input name="label" required aria-label="What the code is for" placeholder="What it's for, like Avis Worldwide Discount (AWD)" autoComplete="off" className={field} />
        <div className="flex gap-2">
          <input name="code" required aria-label="Code" placeholder="Code" autoComplete="off" className={`${field} min-w-0 flex-1 font-mono`} />
          <button className="press min-h-11 shrink-0 rounded-xl bg-hot px-4 text-sm font-bold text-white">Add</button>
        </div>
        <input name="notes" aria-label="Notes" placeholder="Notes (optional)" autoComplete="off" className={field} />
      </form>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hot">{error}</p>}
      <p className="mt-2 text-xs text-muted">Shared with Claude for bookings. Don't add passport, licence or card numbers.</p>
    </section>
  )
}

/** Booked flights, stays and plans into the phone's own calendar. Built here from the saved trip, so it works with no signal. */
function Calendar({ trip }: { trip: Trip }) {
  const [saved, setSaved] = useState('')
  const save = () => {
    const url = URL.createObjectURL(new Blob([tripIcs(trip, Date.now())], { type: 'text/calendar' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `${trip.name.replace(/[^\w ]+/g, '').trim() || 'Trip'}.ics` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    const n = tripEvents(trip).length
    setSaved(`Saved ${n} event${n === 1 ? '' : 's'}. Open the file to add them.`)
  }
  return (
    <section aria-label="Calendar" className={section}>
      <h3 className={label}>Calendar</h3>
      <button onClick={save} className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-line px-3 text-sm font-bold text-teal">
        <Icon name="calendar" size={18} />Add to calendar
      </button>
      <p role="status" className="mt-2 text-sm text-muted">{saved || 'Booked flights, stays and plans. No codes or costs.'}</p>
    </section>
  )
}

/** Uploaded booking files, and how many this phone has in its cache. Save fetches the rest while there's signal. */
function useSavedFiles(trip: Trip) {
  const files = [...new Set((trip.documents ?? []).map((d) => d.file).filter(Boolean))]
  const key = files.join('|')
  const [saved, setSaved] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const has = (f: string) => hasSavedDoc(f)
  const count = async () => ('caches' in window ? (await Promise.all(files.map(has))).filter(Boolean).length : 0)
  useEffect(() => {
    void count().then(setSaved)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (!navigator.onLine || !('caches' in window)) return setNote('Connect to save files')
    setBusy(true)
    setNote('Saving files...')
    await Promise.all(files.map(cacheDocFile))
    const n = await count()
    setSaved(n)
    setBusy(false)
    setNote(n >= files.length ? `${n} file${n === 1 ? '' : 's'} saved on this phone` : `Saved ${n} of ${files.length}. Try again with better signal`)
  }
  return { total: files.length, saved, note, busy, save }
}

const PROMPTS = [
  'What needs my attention in Tandem this week?',
  'Book the next thing in Tandem with me, using Claude in Chrome. Stop before paying.',
  'Find my booking confirmations in Gmail and add them to Tandem as documents.',
  'Look at the weather for our trip in Tandem and suggest swaps for any rough days.',
]

export function Profile({ trip, trips, who, synced, queued, onClose, onTrip, onSwitch, unit, onUnit, onAlerts }: { trip: Trip; trips: TripChoice[]; who: string; synced: string | null; queued: number; onClose: () => void; onTrip: (id: string) => void; onSwitch: () => void; unit: 'F' | 'C'; onUnit: (u: 'F' | 'C') => void; onAlerts: () => void }) {
  const [map, setMap] = useState<MapState | null>(null)
  const [push, setPush] = useState<PushState | null>(null)
  const [copied, setCopied] = useState(false)
  const [remember, setRemember] = useState(rememberMap)
  const [cards, setCards] = useState(cardStyle)
  const [people, savePerson] = usePeople()
  const [online, setOnline] = useState(navigator.onLine)
  const [others, setOthers] = useState<Record<string, ReadinessSummary> | null>(null)
  const files = useSavedFiles(trip)
  useEffect(() => {
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', on)
    }
  }, [])
  useEffect(() => {
    void mapState().then(setMap)
    void pushState().then(setPush)
    void getReadiness().then((r) => setOthers(r ?? {}))
  }, [])
  const go = (hash: string) => {
    location.hash = hash
    onClose()
  }
  const now = Date.now()
  const ready = map !== null && push !== null && files.saved !== null
  const rows = ready ? phoneReadiness({ standalone: isStandalone(), synced, now, map, push, queued, files: files.total, filesSaved: files.saved ?? 0 }) : []
  const allReady = rows.every((r) => r.status === 'ok')
  const summaryKey = ready ? JSON.stringify(rows.map(({ key, status, label: rowLabel, detail }) => ({ key, status, label: rowLabel, detail }))) : ''
  useEffect(() => {
    if (!summaryKey || !online) return
    void postReadiness(who, JSON.parse(summaryKey) as ReadinessRowSummary[])
  }, [who, summaryKey, online])
  const otherTravellers = trip.travellers.filter((n) => n !== who)
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:items-end md:justify-start" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Profile" onClick={(e) => e.stopPropagation()} className="sheet pb-safe scroller max-h-[88dvh] mx-auto w-full max-w-xl rounded-t-sheet bg-card px-4 pt-2.5 md:m-3 md:px-5 md:max-h-[calc(100dvh-24px)] md:w-96 md:rounded-sheet">
        <div className="flex items-center justify-between pb-2">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight">{who}</h2>
            <button onClick={onSwitch} className="press min-h-11 text-sm font-bold text-teal">Not you? Switch</button>
          </div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 items-center justify-center"><Icon name="close" size={20} /></button>
        </div>

        <section aria-label="Ready for no signal" className={section}>
          <h3 className={label}>Ready for no signal</h3>
          {!ready ? (
            <div className="shimmer h-11 rounded-xl" />
          ) : allReady ? (
            <p className="flex min-h-11 items-center gap-2 rounded-xl bg-ok/15 px-3 py-2 text-sm font-bold text-ok">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ok text-on-ok"><Icon name="check" size={13} /></span>
              Ready for no signal on this phone
            </p>
          ) : (
            <ul className="grid gap-1.5">
              {rows.map((r) => (
                <li key={r.key} className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {r.status === 'ok' ? (
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-ok text-on-ok"><Icon name="check" size={13} /></span>
                    ) : (
                      <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-hot/15 text-[13px] leading-none font-extrabold text-hot">!</span>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-snug">{r.label}</p>
                      <p className="text-xs font-medium text-muted leading-snug">{r.detail}</p>
                    </div>
                  </div>
                  {r.action === 'files' ? (
                    <button data-edit onClick={() => void files.save()} disabled={!online || files.busy} className="press min-h-11 shrink-0 rounded-xl border-2 border-line px-3 text-sm font-bold text-teal disabled:opacity-50">
                      {r.actionLabel}
                    </button>
                  ) : r.action && (
                    <button onClick={() => (r.action === 'map' ? go('Map') : onAlerts())} className="press min-h-11 shrink-0 rounded-xl border-2 border-line px-3 text-sm font-bold text-teal">
                      {r.actionLabel}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {files.total > 0 && (files.note || (!online && (files.saved ?? 0) < files.total)) && (
            <p role="status" className="mt-2 text-sm text-muted">{online ? files.note : 'Connect to save files'}</p>
          )}
          {others && otherTravellers.map((name) => {
            const other = otherPhoneReadiness(name, others[name], now)
            if (other.state === 'ready') {
              return (
                <div key={name} className="mt-2 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-ok/15 px-3 py-2 text-sm font-bold text-ok">
                  <span className="flex items-center gap-2">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ok text-on-ok"><Icon name="check" size={13} /></span>
                    {other.line}
                  </span>
                  <span className="shrink-0 text-xs font-semibold opacity-80">{other.checked}</span>
                </div>
              )
            }
            if (other.state === 'fix') {
              return (
                <div key={name} className="mt-2 rounded-xl bg-paper px-3 py-2">
                  <div className="flex min-h-7 items-center justify-between gap-2">
                    <span className="text-sm font-bold">{other.line}</span>
                    <span className="shrink-0 text-xs font-semibold text-muted">{other.checked}</span>
                  </div>
                  <ul className="mt-1.5 grid gap-1.5">
                    {other.fixes.map((r) => (
                      <li key={r.key} className="flex items-start gap-2.5 py-0.5">
                        <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-hot/15 text-[13px] leading-none font-extrabold text-hot">!</span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold leading-snug">{r.label}</p>
                          <p className="text-xs font-medium text-muted leading-snug">{r.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            }
            return (
              <p key={name} className="mt-2 flex min-h-11 items-center rounded-xl bg-paper px-3 py-2 text-sm font-semibold text-muted">
                {other.line}
              </p>
            )
          })}
        </section>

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

        <Calendar trip={trip} />

        <TravelDetails person={people.find((p) => p.name === who) ?? blankPerson(who)} onSave={savePerson} />
        <Clothes person={people.find((p) => p.name === who) ?? blankPerson(who)} onSave={savePerson} />

        <section aria-label="Reminders" className={section}>
          <h3 className={label}>Reminders</h3>
          <button onClick={onAlerts} className={link}>Alerts and notifications<Icon name="bell" size={18} /></button>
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
            {THEMES.map(([value, name]) => <button key={value} onClick={() => value !== getTheme() && setTheme(value)} aria-pressed={value === getTheme()} className={`press min-h-11 rounded-lg text-sm font-bold ${value === getTheme() ? 'bg-teal text-on-teal' : 'text-muted'}`}>{name}</button>)}
          </div>
          <p className="mt-2 text-sm text-muted">Auto follows this device.</p>
          <p className="mt-3 text-sm text-muted">Plan cards</p>
          {/* Each choice shows a tiny day. Expanded's rows stretch to their lengths on hover or once chosen. */}
          <div className="mt-1 grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
            {(['compact', 'expanded'] as const).map((s) => (
              <button key={s} onClick={() => { setCardStyle(s); setCards(s) }} aria-pressed={s === cards} className={`card-preview ${s} press flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-bold ${s === cards ? 'bg-teal text-on-teal' : 'text-muted'}`}>
                <span aria-hidden="true" className="flex w-5 shrink-0 flex-col gap-[3px]">
                  {PREVIEW.map((h, i) => <span key={i} className="bar block rounded-full bg-current" style={{ '--h': `${h}px` } as React.CSSProperties} />)}
                </span>
                {s === 'expanded' ? 'Expanded' : 'Compact'}
              </button>
            ))}
          </div>
          <p className="mt-1 text-sm text-muted">Expanded spaces plans by how long they take.</p>
          <p className="mt-3 text-sm text-muted">Temperature</p>
          <div className="mt-1 grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
            {(['F', 'C'] as const).map((u) => <button key={u} onClick={() => onUnit(u)} aria-pressed={u === unit} className={`press min-h-11 rounded-lg text-sm font-bold ${u === unit ? 'bg-teal text-on-teal' : 'text-muted'}`}>°{u}</button>)}
          </div>
        </section>

        <section aria-label="This trip" className={section}>
          <h3 className={label}>This trip</h3>
          <div className="grid gap-2">
            <button onClick={() => go('Lists/Checklist')} className={link}>Checklist</button>
            <button onClick={() => go('Lists/Bookings')} className={link}>To book</button>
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
          <ol className="list-decimal space-y-1 pl-5 text-sm leading-snug text-muted">
            <li>In Claude, open Settings, then Connectors, then Add custom connector.</li>
            <li>Paste this address and sign in with the Tandem passphrase {trip.travellers.length > 1 ? `(${trip.travellers.filter((n) => n !== who)[0] ?? 'your partner'} has it)` : ''}.</li>
            <li>Start a chat and say you're {who}, so Claude knows who it's helping.</li>
          </ol>
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(connectorUrl())
              setCopied(true)
            }}
            className="press mt-1 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 text-left text-sm font-semibold"
          >
            <span className="min-w-0 truncate">{connectorUrl()}</span><span className="shrink-0 font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <p className="mt-3 text-sm text-muted">Things to ask</p>
          <ul className="mt-1 grid gap-1.5">
            {PROMPTS.map((p) => <li key={p}><PromptButton text={p} /></li>)}
          </ul>
        </section>

        <Phones />
        {/* Ends the password sign-in on this browser; the site comes back view-only. */}
        <a href={SIGN_OUT} className="press mb-3 flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-line text-sm font-bold text-ink">Sign out</a>
        <p className="border-t-2 border-dashed border-line py-4 text-center text-xs font-semibold text-muted">{agoLabel(synced, Date.now())}. Tandem, built {__BUILT__}</p>
      </div>
    </div>
  )
}
