// Everything that isn't a place in the trip, behind your initial at the top of every screen: what
// needs you, then one list of rows that open. Only one is open at a time.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SIGN_OUT } from '../lib/view'
import { cacheDocFile, hasSavedDoc } from '../../shared/documents'
import { agoLabel, dayLabel, localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { getReadiness, postReadiness, type TripChoice } from '../lib/sync'
import { mapState, type MapState } from '../lib/offlineMap'
import { pushState, type PushState } from '../lib/push'
import { isStandalone, otherPhoneReadiness, phoneReadiness, type ReadinessRowSummary, type ReadinessSummary } from '../lib/readiness'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { cardStyle, type CardStyle, dayCard, rememberMap, setCardStyle, setDayCard, setRememberMap, type DayCard } from '../lib/prefs'
import { blankPerson, DEFAULT_WEAR, type Person } from '../../shared/people'
import type { AlertOptions } from '../../shared/alerts'
import { validate } from '../../shared/validate'
import { NeedsYou, Notifications } from './Alerts'
import { Choice } from './Choice'
import { Icon } from './Icon'
import { Info } from './Info'
import { Sheet } from './Sheet'
import { ui } from './ui'
import { tripEvents, tripIcs } from '../../shared/ics'

declare const __BUILT__: string

/** The Claude connector lives on this same address. */
const connectorUrl = () => `${location.origin}/mcp`
const THEMES: [Theme, string][] = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]
const DAY_CARDS: [DayCard, string][] = [['drawing', 'Drawing'], ['photos', 'Photos'], ['text', 'Text']]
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

export type MenuPart = 'all' | 'notifications' | 'offline' | 'trip' | 'travel' | 'clothes' | 'display' | 'claude' | 'version'

const lead = (name: string) => <span aria-hidden="true" className="flex w-6 shrink-0 justify-center text-muted"><Icon name={name} size={19} /></span>

/** A row that opens its details underneath (docs/DESIGN.md, "Lists are slim rows that open"). */
function Opener({ title, sub, icon, warn, open, onToggle, children }: { title: string; sub: string; icon: string; warn?: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const box = useRef<HTMLLIElement>(null)
  // Opened low on the screen, its details would sit under the fold.
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [open])
  return (
    <li ref={box} className={ui.row}>
      <button onClick={onToggle} aria-expanded={open} className="press flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left">
        {lead(icon)}
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-snug font-semibold">{title}</span>
          <span className={`block truncate text-[13px] leading-snug font-medium ${warn ? 'text-hot' : 'text-muted'}`}>{sub}</span>
        </span>
        <span className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={16} /></span>
      </button>
      {open && <div className="enter px-3.5 pb-4">{children}</div>}
    </li>
  )
}

function PromptButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => { void navigator.clipboard?.writeText(text); setCopied(true) }} className="press flex min-h-11 w-full items-start gap-2 rounded-xl bg-paper px-3 py-2 text-left text-sm leading-snug font-semibold">
      <span className="min-w-0 flex-1">{text}</span><span className="shrink-0 text-xs font-bold text-muted">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/** How clothing suggestions are worded for this traveller: men's or women's cuts, and a style. */
function Clothes({ person, onSave }: { person: Person; onSave: (p: Person) => Promise<string | null> }) {
  const [error, setError] = useState('')
  const wear = person.wear ?? DEFAULT_WEAR
  const save = async (next: Partial<Person['wear']>) => setError((await onSave({ ...person, wear: { ...wear, ...next } })) ?? '')
  return (
    <div className="grid gap-2">
      <Choice label="Cut" hideLabel value={wear.cut} onChange={(c) => void save({ cut: c as Person['wear']['cut'] })} options={[{ value: 'mens', label: "Men's" }, { value: 'womens', label: "Women's" }]} />
      <Choice label="Style" hideLabel value={wear.style} onChange={(c) => void save({ style: c as Person['wear']['style'] })} options={(['casual', 'smart', 'dressy'] as const).map((v) => ({ value: v, label: STYLE[v] }))} />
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
  const field = ui.field
  return (
    <div>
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
            <button onClick={() => { void navigator.clipboard?.writeText(c.code); setCopied(c.id) }} className="press min-h-11 px-1 text-sm font-bold text-muted">{copied === c.id ? 'Copied' : 'Copy'}</button>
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
          <button className="press min-h-11 shrink-0 rounded-xl border border-line px-4 text-sm font-bold">Add</button>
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
        <button onClick={save} className="press flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line px-3 text-sm font-bold text-muted">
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

export function Menu({ trip, trips, who, start, synced, queued, opts, people, onSave, onClose, onTrip, onSwitch, unit, onUnit }: {
  trip: Trip
  trips: TripChoice[]
  who: string
  /** A row to open straight away. */
  start: MenuPart
  synced: string | null
  queued: number
  opts: AlertOptions
  people: Person[]
  onSave: (p: Person) => Promise<string | null>
  onClose: () => void
  onTrip: (id: string) => void
  onSwitch: () => void
  unit: 'F' | 'C'
  onUnit: (u: 'F' | 'C') => void
}) {
  const [part, setPart] = useState<MenuPart>(start)
  const row = (p: MenuPart) => ({ open: part === p, onToggle: () => setPart(part === p ? 'all' : p) })
  const [map, setMap] = useState<MapState | null>(null)
  const [push, setPush] = useState<PushState | null>(null)
  const [copied, setCopied] = useState(false)
  const [remember, setRemember] = useState(rememberMap)
  const [cards, setCards] = useState(cardStyle)
  const [top, setTop] = useState(dayCard)
  const [theme, pickTheme] = useState(getTheme)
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
  const problems = validate(trip, localDate(now, trip.timeZone)).length
  const fixes = rows.filter((r) => r.status !== 'ok').length
  const pages = [
    { name: 'Plan checks', icon: 'info', n: problems, hash: 'Lists/Checks' },
    { name: 'Deleted', icon: 'undo', n: trip.deleted.length, hash: 'Lists/Deleted' },
  ].filter((p) => p.n > 0)
  return (
    <Sheet title={who} label="Menu" onClose={onClose}>
      <div className="grid gap-4">
        {part !== 'notifications' && <NeedsYou trip={trip} person={me} opts={opts} onGo={go} />}
        <ul aria-label="More" className={ui.card}>
          <Opener title="Notifications" icon="bell" sub={push === null ? 'Checking' : push === 'on' ? 'On for this phone' : push === 'unsupported' ? 'Not in this browser' : 'Off on this phone'} {...row('notifications')}>
            <Notifications who={who} person={me} onSave={onSave} />
          </Opener>
          <Opener title="Ready for no signal" icon="offline" warn={ready && fixes > 0} sub={!ready ? 'Checking' : fixes ? `${fixes} ${fixes === 1 ? 'thing' : 'things'} to fix` : 'All saved on this phone'} {...row('offline')}>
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
                      <button data-edit onClick={() => void files.save()} disabled={!online || files.busy} className="press min-h-11 shrink-0 rounded-xl border border-line px-3 text-sm font-bold disabled:opacity-50">
                        {r.actionLabel}
                      </button>
                    ) : r.action && (
                      <button onClick={() => (r.action === 'map' ? go('Map') : setPart('notifications'))} className="press min-h-11 shrink-0 rounded-xl border border-line px-3 text-sm font-bold">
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
          </Opener>
          <Opener title={trips.length > 1 ? 'Trips and calendar' : 'Calendar'} icon="calendar" sub={trip.name} {...row('trip')}>
          {trips.length > 1 && <ul className="mb-2 grid gap-2">
            {trips.map((t) => (
              <li key={t.id}>
                <button onClick={() => { onTrip(t.id); onClose() }} aria-current={t.id === trip.id ? 'true' : undefined} className={`press flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left ${t.id === trip.id ? 'bg-paper shadow-[inset_0_0_0_2px_var(--teal)]' : 'bg-paper'}`}>
                  <span className="min-w-0"><span className="block truncate font-bold">{t.name}</span><span className="block text-[13px] font-semibold opacity-80">{t.startDate && t.endDate ? `${dayLabel(t.startDate)} to ${dayLabel(t.endDate)}` : ''}</span></span>
                  {t.id === trip.id && <Icon name="check" size={18} />}
                </button>
              </li>
            ))}
          </ul>}
            <Calendar trip={trip} />
            <p className="mt-2 text-[13px] text-muted">To start a new trip, ask Claude to plan it in Tandem.</p>
          </Opener>
          <Opener title="Travel details" icon="car" sub={[me.rentalCar || 'No rental company', me.codes.length ? `${me.codes.length} code${me.codes.length === 1 ? '' : 's'}` : 'No codes'].join(' · ')} {...row('travel')}>
            <TravelDetails person={me} onSave={onSave} />
          </Opener>
          <Opener title="Clothes style" icon="shirt" sub={`${wear.cut === 'womens' ? "Women's" : "Men's"} · ${STYLE[wear.style] ?? 'Casual'}`} {...row('clothes')}>
            <Clothes person={me} onSave={onSave} />
          </Opener>
          <Opener title="Display" icon="view" sub={`${THEMES.find(([t]) => t === theme)?.[1] ?? 'Auto'} theme · °${unit}`} {...row('display')}>
            <div className="grid gap-3">
              <Choice label="Theme" value={theme} onChange={(t) => { setTheme(t as Theme); pickTheme(t as Theme) }} options={THEMES.map(([value, label]) => ({ value, label }))} />
              <Choice label="Top of each day" value={top} onChange={(c) => { setDayCard(c as DayCard); setTop(c as DayCard) }} options={DAY_CARDS.map(([value, label]) => ({ value, label }))} />
              <Choice label="Space between plans" value={cards} onChange={(c) => { setCardStyle(c as CardStyle); setCards(c as CardStyle) }} options={[{ value: 'compact', label: 'Even' }, { value: 'expanded', label: 'By time' }]} />
              <Choice label="Temperature" value={unit} onChange={(u) => onUnit(u as 'F' | 'C')} options={[{ value: 'F', label: '°F' }, { value: 'C', label: '°C' }]} />
              <label className="flex min-h-12 items-center justify-between gap-3 text-[15px] font-semibold">
                Open the map where I left it
                <input type="checkbox" checked={remember} onChange={(e) => { setRememberMap(e.target.checked); setRemember(e.target.checked) }} className="size-6 accent-[var(--teal)]" />
              </label>
            </div>
          </Opener>
          <Opener title="Plan with Claude" icon="spark" sub="Connect Claude, then ask" {...row('claude')}>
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
                className="press mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-paper px-3 text-left text-sm font-semibold"
              >
                <span className="min-w-0 truncate">{connectorUrl()}</span><span className="shrink-0 font-bold text-muted">{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <p className="mt-3 text-sm text-muted">Things to ask</p>
              <ul className="mt-1 grid gap-1.5">
                {PROMPTS.map((p) => <li key={p}><PromptButton text={p} /></li>)}
              </ul>
          </Opener>
          <Opener title="Phones and version" icon="info" warn={oldPhones.length > 0} sub={oldPhones.length ? `${oldPhones.map((c) => c.name).join(', ')}: old version` : agoLabel(synced, now)} {...row('version')}>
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
          {pages.map((p) => (
            <li key={p.name} className={ui.row}>
              <button onClick={() => go(p.hash)} className="press flex min-h-14 w-full items-center gap-3 px-3.5 text-left text-[15px] font-semibold">
                {lead(p.icon)}<span className="flex-1">{p.name}</span><span className="text-muted tabular-nums">{p.n}</span><span className="-rotate-90 text-muted"><Icon name="chevron" size={16} /></span>
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onSwitch} className={ui.secondary}>Not {who}?</button>
          {/* Ends the password sign-in on this browser; the site comes back view-only. */}
          <a href={SIGN_OUT} className={ui.secondary}>Sign out</a>
        </div>
      </div>
    </Sheet>
  )
}
