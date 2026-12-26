// What needs attention now, what's coming up, and how this phone gets told about it, for the Menu.
// The list and the notifications come from the same rules, so they always agree.
import { useEffect, useState } from 'react'
import { dueAlerts, upcomingAlerts, type Alert, type AlertOptions } from '../../shared/alerts'
import { ALERT_KINDS, type AlertKind } from '../../shared/notify'
import type { Person } from '../../shared/people'
import { clock, dayLabel, localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { pushState, sendTest, turnOff, turnOn, type PushState } from '../lib/push'
import { Icon } from './Icon'
import { Info } from './Info'
import { ui } from './ui'

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export const alertOptions = (now: number, weather: AlertOptions['weather'], unit: AlertOptions['unit']): AlertOptions => ({ now, zone: zone(), weather, unit })

function Row({ alert, when, onGo }: { alert: Alert; when?: string; onGo: (a: Alert) => void }) {
  return (
    <li className={ui.row}>
      <button onClick={() => onGo(alert)} className="press flex min-h-12 w-full items-start gap-3 px-3.5 py-2.5 text-left">
        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${alert.urgent ? 'bg-hot' : 'bg-line'}`} />
        <span className="min-w-0 flex-1">
          {when && <span className="block text-[13px] font-semibold text-muted">{when}</span>}
          <span className="block text-[15px] leading-snug font-semibold">{alert.title}</span>
          {alert.body && <span className="mt-0.5 block text-sm leading-snug text-muted">{alert.body}</span>}
        </span>
      </button>
    </li>
  )
}

function ThisPhone({ who }: { who: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => void pushState().then(setState), [])
  if (!state) return <div className="shimmer h-20 rounded-card" />
  return (
    <div>
      {state === 'on' && (
        <>
          <p className="font-bold">Notifications are on for this phone</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button disabled={busy} onClick={async () => { setBusy(true); setNote((await sendTest()) ? 'Sent. It should arrive in a few seconds.' : 'Could not send. Check your signal.'); setBusy(false) }} className={ui.secondary}>Send a test</button>
            <button disabled={busy} onClick={async () => { setBusy(true); await turnOff(); setState(await pushState()); setBusy(false) }} className={ui.quiet}>Turn off</button>
          </div>
        </>
      )}
      {state === 'off' && (
        <>
          <p className="font-bold">Get reminders on this phone</p>
          <button disabled={busy} onClick={async () => { setBusy(true); setNote((await turnOn(who)) ?? ''); setState(await pushState()); setBusy(false) }} className={`${ui.primary} mt-2`}>Turn on notifications</button>
        </>
      )}
      {state === 'needs-home-screen' && (
        <>
          <p className="font-bold">Add Tandem to your Home Screen first</p>
          <p className="mt-0.5 text-sm text-muted">Safari: Share, then Add to Home Screen. Open Tandem from there.</p>
        </>
      )}
      {state === 'blocked' && <p className="text-sm font-semibold">Notifications are blocked for Tandem. Allow them in this phone's Settings, under Notifications, then come back.</p>}
      {state === 'unsupported' && <p className="text-sm font-semibold">This browser can't show notifications. The list here still keeps you up to date.</p>}
      {note && <p role="status" className="mt-2 text-sm font-semibold text-muted">{note}</p>}
    </div>
  )
}

function Kinds({ person, onSave }: { person: Person; onSave: (p: Person) => Promise<string | null> }) {
  const [error, setError] = useState('')
  // The switch moves at once; a failed save puts it back and says why.
  const [prefs, setPrefs] = useState(person.alerts)
  useEffect(() => setPrefs(person.alerts), [person.alerts])
  const flip = async (k: AlertKind, on: boolean) => {
    const before = prefs
    const next = { ...prefs, [k]: on }
    setPrefs(next)
    const err = await onSave({ ...person, alerts: next })
    setError(err ?? '')
    if (err) setPrefs(before)
  }
  return (
    <section aria-label="What to get">
      <h3 className="flex items-center justify-between text-sm font-semibold text-muted">What to get<Info label="When reminders come">Booking and cancellation reminders come at 9 AM your time. On the trip, Today comes at 7:30 AM and Tomorrow at 7 PM. Your choices apply on every phone you use.</Info></h3>
      <ul>
        {(Object.keys(ALERT_KINDS) as AlertKind[]).map((k) => (
          <li key={k} className={ui.row}>
            <label className="flex min-h-12 items-center justify-between gap-3 text-[15px] font-semibold">
              {ALERT_KINDS[k]}
              <input type="checkbox" checked={prefs[k]} onChange={(e) => void flip(k, e.target.checked)} className="size-6 shrink-0 accent-[var(--teal)]" />
            </label>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hot">{error}</p>}
    </section>
  )
}

const FEW = 3

/** What needs you now, then what comes up this week. Only the first few show until asked. */
export function NeedsYou({ trip, person, opts, onGo }: { trip: Trip; person: Person; opts: AlertOptions; onGo: (hash: string) => void }) {
  const [all, setAll] = useState(false)
  const allowed = (a: Alert) => person.alerts[a.kind]
  const z = zone()
  const when = (a: Alert) => {
    const d = localDate(a.at, z)
    const t = new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(a.at)
    return `${d === localDate(opts.now, z) ? 'Today' : dayLabel(d)}, ${clock(t)}`
  }
  const list = [...dueAlerts(trip, opts).filter(allowed).map((a) => ({ a, at: '' })), ...upcomingAlerts(trip, opts).filter(allowed).map((a) => ({ a, at: when(a) }))]
  const due = list.filter((x) => !x.at).length
  const shown = all ? list : list.slice(0, Math.max(FEW, Math.min(due, FEW)))
  return (
    <section aria-label="Needs you" className="grid gap-1.5">
      <h3 className={ui.label}>Needs you</h3>
      <ul className={ui.card}>
        {!due && <li className={`flex min-h-12 items-center gap-2 px-3.5 text-[15px] font-semibold ${ui.row}`}><span className="text-ok"><Icon name="check" size={18} /></span>Nothing right now</li>}
        {shown.map(({ a, at }) => <Row key={a.key} alert={a} when={at} onGo={() => onGo(a.url.slice(1))} />)}
        {list.length > shown.length && <li><button onClick={() => setAll(true)} className="press min-h-11 w-full px-3.5 text-left text-sm font-bold text-muted">Show {list.length - shown.length} more</button></li>}
      </ul>
    </section>
  )
}

/** Notifications on this phone, and which kinds to send. */
export function Notifications({ who, person, onSave }: { who: string; person: Person; onSave: (p: Person) => Promise<string | null> }) {
  return <div className="grid gap-3"><ThisPhone who={who} /><Kinds person={person} onSave={onSave} /></div>
}

/** How many alerts need attention, for the count on your initial. */
export const alertCount = (trip: Trip, person: Person | undefined, opts: AlertOptions) =>
  dueAlerts(trip, opts).filter((a) => !person || person.alerts[a.kind]).length
