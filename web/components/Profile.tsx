// Who's on this phone, their trips and how the app looks. Opens from the initial at the top of every screen.
// Four groups, each with a short label: this phone's readiness, the trip, you, and settings. Anything
// long (travel details, clothes, Claude, versions) is a slim row that opens.
import { useEffect, useState, type ReactNode } from 'react'
import { SIGN_OUT } from '../lib/view'
import { cacheDocFile, hasSavedDoc } from '../../shared/documents'
import { agoLabel, dayLabel } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { getReadiness, postReadiness, type TripChoice } from '../lib/sync'
import { mapState, type MapState } from '../lib/offlineMap'
import { pushState, type PushState } from '../lib/push'
import { isStandalone, otherPhoneReadiness, phoneReadiness, type ReadinessRowSummary, type ReadinessSummary } from '../lib/readiness'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { cardStyle, dayCard, rememberMap, setCardStyle, setDayCard, setRememberMap, type DayCard } from '../lib/prefs'
import { usePeople } from '../lib/people'
import { blankPerson, DEFAULT_WEAR, type Person } from '../../shared/people'
import { Icon } from './Icon'
import { Info } from './Info'
import { tripEvents, tripIcs } from '../../shared/ics'

declare const __BUILT__: string

/** The Claude connector lives on this same address. */
const connectorUrl = () => `${location.origin}/mcp`
const THEMES: [Theme, string][] = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]
const DAY_CARDS: [DayCard, string][] = [['drawing', 'Drawing'], ['photos', 'Photos'], ['text', 'Text']]
const section = 'border-t-2 border-dashed border-line py-4'
const label = 'font-hand mb-2 text-teal'
/** A tiny day for the card style preview: a short drive, a long hike, lunch, an afternoon walk. */
const PREVIEW = [5, 16, 4, 11]
const segment = 'grid gap-1 rounded-xl bg-paper p-1'
const seg = (on: boolean) => `press min-h-10 rounded-lg px-1 text-sm font-bold ${on ? 'bg-teal text-on-teal' : 'text-muted'}`
const tick = <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ok text-on-ok"><Icon name="check" size={13} /></span>
const bang = <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-hot/15 text-[13px] leading-none font-extrabold text-hot">!</span>

type Client = { name: string; built: string; at: string }
const isOld = (c: Client) => !!c.built && c.built < __BUILT__

/** Which version each traveller's phone last ran, so one stuck on an old copy is easy to spot. */
function useClients() {
  const [list, setList] = useState<Client[]>([])
  useEffect(() => {
    void fetch('/api/clients', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then(setList)
      .catch(() => {})
  }, [])
  return list
}

/** A slim row that opens its details underneath (docs/DESIGN.md, "Lists are slim rows that open"). */
function Opener({ title, sub, icon, warn, children }: { title: string; sub: string; icon: string; warn?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-xl bg-paper">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="press flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-teal"><Icon name={icon} size={17} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold leading-snug">{title}</span>
          <span className={`block truncate text-[13px] font-medium leading-snug ${warn ? 'text-hot' : 'text-muted'}`}>{sub}</span>
        </span>
        <span className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={16} /></span>
      </button>
      {open && <div className="enter px-3 pb-3">{children}</div>}
    </div>
  )
}

/** One setting on one line: a short name on the left, its control on the right. */
function Setting({ name, info, children }: { name: string; info?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <span className="flex min-h-12 min-w-0 flex-1 items-center text-[15px] font-semibold">
        {name}
        {info && <span className="ml-1 inline-flex"><Info label={`About ${name.toLowerCase()}`}>{info}</Info></span>}
      </span>
      {children}
    </div>
  )
}

function PromptButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { void navigator.clipboard?.writeText(text); setCopied(true) }} className="press flex min-h-11 w-full items-start gap-2 rounded-xl bg-card px-3 py-2 text-left text-sm leading-snug font-semibold">
      <span className="min-w-0 flex-1">{text}</span><span className="shrink-0 text-xs font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/** How clothing suggestions are worded for this traveller: men's or women's cuts, and a style. */
function Clothes({ person, onSave }: { person: Person; onSave: (p: Person) => Promise<string | null> }) {
  const [error, setError] = useState('')
  const wear = person.wear ?? DEFAULT_WEAR
  const save = async (next: Partial<Person['wear']>) => setError((await onSave({ ...person, wear: { ...wear, ...next } })) ?? '')
  const pill = (on: boolean) => `press min-h-10 rounded-lg text-sm font-bold ${on ? 'bg-teal text-on-teal' : 'text-muted'}`
  return (
    <div>
      <div role="radiogroup" aria-label="Cut" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">
        {(['mens', 'womens'] as const).map((c) => <button key={c} role="radio" aria-checked={wear.cut === c} onClick={() => void save({ cut: c })} className={pill(wear.cut === c)}>{c === 'mens' ? "Men's" : "Women's"}</button>)}
      </div>
      <div role="radiogroup" aria-label="Style" className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-card p-1">
        {(['casual', 'smart', 'dressy'] as const).map((s) => <button key={s} role="radio" aria-checked={wear.style === s} onClick={() => void save({ style: s })} className={pill(wear.style === s)}>{STYLE[s]}</button>)}
      </div>
      {error && <p className="mt-2 text-sm font-semibold text-hot">{error}</p>}
    </div>
  )
}
const STYLE = { casual: 'Casual', smart: 'Smart casual', dressy: 'Dressy' } as const

/** The details Claude and the booking screens use: rental company, discount codes, memberships. */
function TravelDetails({ person, onSave }: { person: Person; onSave: (p: Person) => Promise<string | null> }) {
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const save = async (next: Person) => setError((await onSave(next)) ?? '')
  const field = 'min-h-11 w-full rounded-xl border-2 border-line bg-card px-3 text-base font-medium text-ink'
  return (
    <div>
      <label className="block text-sm text-muted">
        Rental car company
        <input key={person.rentalCar} defaultValue={person.rentalCar} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== person.rentalCar && void save({ ...person, rentalCar: e.target.value.trim() })} className={`mt-1 ${field}`} />
      </label>
      <p className="mt-3 text-sm text-muted">Discount codes and memberships</p>
      <ul className="mt-1 grid gap-2">
        {person.codes.map((c) => (
          <li key={c.id} className="flex items-center gap-2 rounded-xl bg-card px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-muted">{c.label}</p>
              <p className="font-mono font-medium select-text">{c.code}</p>
              {c.notes && <p className="text-[13px] text-muted">{c.notes}</p>}
            </div>
            <button onClick={() => { void navigator.clipboard?.writeText(c.code); setCopied(c.id) }} className="press min-h-11 px-1 text-sm font-bold text-teal">{copied === c.id ? 'Copied' : 'Copy'}</button>
            <button onClick={() => void save({ ...person, codes: person.codes.filter((x) => x.id !== c.id) })} aria-label={`Remove ${c.label}`} className="press flex size-11 items-center justify-center text-muted"><Icon name="close" size={16} /></button>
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
        <input name="label" required aria-label="What the code is for" placeholder="What it's for, like Avis AWD" autoComplete="off" className={field} />
        <div className="flex gap-2">
          <input name="code" required aria-label="Code" placeholder="Code" autoComplete="off" className={`${field} min-w-0 flex-1 font-mono`} />
          <button className="press min-h-11 shrink-0 rounded-xl bg-hot px-4 text-sm font-bold text-white">Add</button>
        </div>
        <input name="notes" aria-label="Notes" placeholder="Notes (optional)" autoComplete="off" className={field} />
      </form>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hot">{error}</p>}
      <p className="mt-2 text-xs font-semibold text-muted">Shared with Claude for bookings. Don't add passport, licence or card numbers.</p>
    </div>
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
    <div className="mt-2">
      <div className="flex items-center gap-1">
        <button onClick={save} className="press flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-line px-3 text-sm font-bold text-teal">
          <Icon name="calendar" size={18} />Add to calendar
        </button>
        <Info label="About the calendar file">Booked flights, stays and plans go in. No codes or costs.</Info>
      </div>
      {saved && <p role="status" className="mt-2 text-sm text-muted">{saved}</p>}
    </div>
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
  const [top, setTop] = useState(dayCard)
  const [people, savePerson] = usePeople()
  const [online, setOnline] = useState(navigator.onLine)
  const [others, setOthers] = useState<Record<string, ReadinessSummary> | null>(null)
  const files = useSavedFiles(trip)
  const clients = useClients()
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
  // What needs doing comes first; done checks follow as one quiet line each.
  const sorted = [...rows.filter((r) => r.status !== 'ok'), ...rows.filter((r) => r.status === 'ok')]
  const summaryKey = ready ? JSON.stringify(rows.map(({ key, status, label: rowLabel, detail }) => ({ key, status, label: rowLabel, detail }))) : ''
  useEffect(() => {
    if (!summaryKey || !online) return
    void postReadiness(who, JSON.parse(summaryKey) as ReadinessRowSummary[])
  }, [who, summaryKey, online])
  const otherTravellers = trip.travellers.filter((n) => n !== who)
  const me = people.find((p) => p.name === who) ?? blankPerson(who)
  const wear = me.wear ?? DEFAULT_WEAR
  const oldPhones = clients.filter(isOld)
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
              {tick}
              Ready for no signal on this phone
            </p>
          ) : (
            <ul className="grid gap-1.5">
              {sorted.map((r) =>
                r.status === 'ok' ? (
                  <li key={r.key} className="flex min-h-9 items-center gap-2.5 px-3 text-sm">
                    {tick}
                    <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
                    <span className="shrink-0 text-xs font-medium text-muted">{r.detail}</span>
                  </li>
                ) : (
                  <li key={r.key} className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {bang}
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
                ),
              )}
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
                  <span className="flex items-center gap-2">{tick}{other.line}</span>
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
                        {bang}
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

        <section aria-label="Trip" className={section}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-hand text-teal">{trips.length > 1 ? 'Trips' : 'Trip'}</h3>
            <Info label="About new trips">To start a new trip, ask Claude to plan it in Tandem.</Info>
          </div>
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
          <Calendar trip={trip} />
        </section>

        <section aria-label="You" className={section}>
          <h3 className={label}>You</h3>
          <div className="grid gap-2">
            <Opener title="Travel details" icon="car" sub={[me.rentalCar || 'No rental company', me.codes.length ? `${me.codes.length} code${me.codes.length === 1 ? '' : 's'}` : 'No codes'].join(' · ')}>
              <TravelDetails person={me} onSave={savePerson} />
            </Opener>
            <Opener title="Clothes" icon="shirt" sub={`${wear.cut === 'womens' ? "Women's" : "Men's"} · ${STYLE[wear.style] ?? 'Casual'}`}>
              <Clothes person={me} onSave={savePerson} />
            </Opener>
            <Opener title="Plan with Claude" icon="spark" sub="Connect Claude, then ask">
              <ol className="list-decimal space-y-1 pl-5 text-sm leading-snug text-muted">
                <li>In Claude: Settings, Connectors, Add custom connector.</li>
                <li>Paste this address. Sign in with the Tandem passphrase{otherTravellers[0] ? ` (${otherTravellers[0]} has it)` : ''}.</li>
                <li>Say you're {who} in the chat.</li>
              </ol>
              <button
                onClick={() => {
                  void navigator.clipboard?.writeText(connectorUrl())
                  setCopied(true)
                }}
                className="press mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-card px-3 text-left text-sm font-semibold"
              >
                <span className="min-w-0 truncate">{connectorUrl()}</span><span className="shrink-0 font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <p className="mt-3 text-sm text-muted">Things to ask</p>
              <ul className="mt-1 grid gap-1.5">
                {PROMPTS.map((p) => <li key={p}><PromptButton text={p} /></li>)}
              </ul>
            </Opener>
          </div>
        </section>

        <section aria-label="Settings" className={section}>
          <h3 className={label}>Settings</h3>
          <Setting name="Theme" info="Auto follows this device.">
            <div className={`${segment} w-full grid-cols-3 min-[360px]:w-56`}>
              {THEMES.map(([value, name]) => <button key={value} onClick={() => value !== getTheme() && setTheme(value)} aria-pressed={value === getTheme()} className={seg(value === getTheme())}>{name}</button>)}
            </div>
          </Setting>
          <Setting name="Day card" info="What sits at the top of each day. Tap a photo to see every place.">
            <div className={`${segment} w-full grid-cols-3 min-[360px]:w-56`}>
              {DAY_CARDS.map(([value, name]) => <button key={value} onClick={() => { setDayCard(value); setTop(value) }} aria-pressed={value === top} className={seg(value === top)}>{name}</button>)}
            </div>
          </Setting>
          <Setting name="Plan cards" info="Expanded spaces plans by how long they take.">
            {/* Each choice shows a tiny day. Expanded's rows stretch to their lengths on hover or once chosen. */}
            <div className={`${segment} w-full grid-cols-2 min-[360px]:w-56`}>
              {(['compact', 'expanded'] as const).map((s) => (
                <button key={s} onClick={() => { setCardStyle(s); setCards(s) }} aria-pressed={s === cards} className={`card-preview ${s} ${seg(s === cards)} flex items-center justify-center gap-1.5`}>
                  <span aria-hidden="true" className="flex w-3.5 shrink-0 flex-col gap-[2px]">
                    {PREVIEW.map((h, i) => <span key={i} className="bar block rounded-full bg-current" style={{ '--h': `${Math.round(h * 0.7)}px` } as React.CSSProperties} />)}
                  </span>
                  {s === 'expanded' ? 'Expanded' : 'Compact'}
                </button>
              ))}
            </div>
          </Setting>
          <Setting name="Temperature">
            <div className={`${segment} w-full grid-cols-2 min-[360px]:w-56`}>
              {(['F', 'C'] as const).map((u) => <button key={u} onClick={() => onUnit(u)} aria-pressed={u === unit} className={seg(u === unit)}>°{u}</button>)}
            </div>
          </Setting>
          <label className="flex min-h-12 items-center justify-between gap-3 text-[15px] font-semibold">
            Open the map where I left it
            <input type="checkbox" checked={remember} onChange={(e) => { setRememberMap(e.target.checked); setRemember(e.target.checked) }} className="size-6 accent-[var(--teal)]" />
          </label>
          <button onClick={onAlerts} className="press flex min-h-12 w-full items-center justify-between gap-3 text-left text-[15px] font-semibold">
            Alerts and notifications
            <span className="text-teal"><Icon name="bell" size={20} /></span>
          </button>
        </section>

        <div className={`${section} grid gap-3`}>
          <Opener title="Phones and version" icon="info" warn={oldPhones.length > 0} sub={oldPhones.length ? `${oldPhones.map((c) => c.name).join(', ')}: old version` : `${agoLabel(synced, now)}`}>
            <ul aria-label="Phones" className="grid gap-1.5 text-sm">
              {clients.map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{p.name}</span>
                  <span className={`text-right text-[13px] font-semibold ${isOld(p) ? 'text-hot' : 'text-muted'}`}>
                    {p.built ? `${isOld(p) ? 'Old version, ' : ''}built ${p.built}${p.at ? `, seen ${agoLabel(p.at, now).replace(/^Synced /, '')}` : ''}` : 'Not seen yet'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs font-semibold text-muted">{agoLabel(synced, now)}. Tandem, built {__BUILT__}</p>
          </Opener>
          {/* Ends the password sign-in on this browser; the site comes back view-only. */}
          <a href={SIGN_OUT} className="press mb-3 flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-line text-sm font-bold text-ink">Sign out</a>
        </div>
      </div>
    </div>
  )
}
