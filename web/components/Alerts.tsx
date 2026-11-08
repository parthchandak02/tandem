// The bell: what needs attention now, what's coming up, and how this phone gets told about it.
// The list and the notifications come from the same rules, so they always agree.
import { useEffect, useState } from 'react'
import { dueAlerts, upcomingAlerts, type Alert, type AlertOptions } from '../../shared/alerts'
import { ALERT_KINDS, type AlertKind } from '../../shared/notify'
import { blankPerson, type Person } from '../../shared/people'
import { clock, dayLabel, localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { pushState, sendTest, turnOff, turnOn, type PushState } from '../lib/push'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export const alertOptions = (now: number, weather: AlertOptions['weather'], unit: AlertOptions['unit']): AlertOptions => ({ now, zone: zone(), weather, unit })

function Row({ alert, when, onGo }: { alert: Alert; when?: string; onGo: (a: Alert) => void }) {
  return (
    <li className="border-b-2 border-dashed border-line last:border-b-0">
      <button onClick={() => onGo(alert)} className="press flex min-h-14 w-full items-start gap-3 px-4 py-3 text-left">
        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${alert.urgent ? 'bg-hot' : 'bg-sun'}`} />
        <span className="min-w-0 flex-1">
          {when && <span className="block text-[13px] font-semibold text-muted">{when}</span>}
          <span className="block leading-snug font-bold">{alert.title}</span>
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
  const btn = 'press min-h-11 rounded-xl px-4 text-sm font-bold'
  if (!state) return <div className="shimmer h-20 rounded-card" />
  return (
    <div className="shadow-card rounded-card bg-card p-4">
      {state === 'on' && (
        <>
          <p className="font-bold">Notifications are on for this phone</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button disabled={busy} onClick={async () => { setBusy(true); setNote((await sendTest()) ? 'Sent. It should arrive in a few seconds.' : 'Could not send. Check your signal.'); setBusy(false) }} className={`${btn} bg-teal text-on-teal`}>Send a test</button>
            <button disabled={busy} onClick={async () => { setBusy(true); await turnOff(); setState(await pushState()); setBusy(false) }} className={`${btn} border-2 border-line`}>Turn off</button>
          </div>
        </>
      )}
      {state === 'off' && (
        <>
          <p className="font-bold">Get reminders on this phone</p>
          <p className="mt-0.5 text-sm text-muted">Bookings coming due, free cancellation ending, and on the trip, today and tomorrow at a glance.</p>
          <button disabled={busy} onClick={async () => { setBusy(true); setNote((await turnOn(who)) ?? ''); setState(await pushState()); setBusy(false) }} className={`${btn} mt-2 bg-hot text-white`}>Turn on notifications</button>
        </>
      )}
      {state === 'needs-home-screen' && (
        <>
          <p className="font-bold">Add Tandem to your Home Screen first</p>
          <p className="mt-0.5 text-sm text-muted">On an iPhone, notifications only work in the Home Screen app. In Safari, tap Share, then Add to Home Screen, then open Tandem from there and come back here.</p>
        </>
      )}
      {state === 'blocked' && <p className="text-sm font-semibold">Notifications are blocked for Tandem. Allow them in this phone's Settings, under Notifications, then come back.</p>}
      {state === 'unsupported' && <p className="text-sm font-semibold">This browser can't show notifications. The list here still keeps you up to date.</p>}
      {note && <p role="status" className="mt-2 text-sm font-semibold text-teal">{note}</p>}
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
      <h3 className="font-hand mb-1 px-1 text-teal">What to get</h3>
      <ul className="shadow-card rounded-card bg-card">
        {(Object.keys(ALERT_KINDS) as AlertKind[]).map((k) => (
          <li key={k} className="border-b-2 border-dashed border-line last:border-b-0">
            <label className="flex min-h-12 items-center justify-between gap-3 px-4 font-semibold">
              {ALERT_KINDS[k]}
              <input type="checkbox" checked={prefs[k]} onChange={(e) => void flip(k, e.target.checked)} className="size-6 shrink-0 accent-[var(--teal)]" />
            </label>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hot">{error}</p>}
      <p className="mt-2 px-1 text-sm text-muted">Booking and cancellation reminders come at 9 AM your time. On the trip, Today comes at 7:30 AM and Tomorrow at 7 PM. These choices are yours, on every phone you use.</p>
    </section>
  )
}

export function AlertsSheet({ trip, who, people, onSave, opts, onClose }: { trip: Trip; who: string; people: Person[]; onSave: (p: Person) => Promise<string | null>; opts: AlertOptions; onClose: () => void }) {
  const person = people.find((p) => p.name === who) ?? blankPerson(who)
  const allowed = (a: Alert) => person.alerts[a.kind]
  const now = dueAlerts(trip, opts).filter(allowed)
  const soon = upcomingAlerts(trip, opts).filter(allowed)
  const go = (a: Alert) => {
    location.hash = a.url.slice(1)
    onClose()
  }
  const z = zone()
  const when = (a: Alert) => {
    const d = localDate(a.at, z)
    const t = new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(a.at)
    return `${d === localDate(opts.now, z) ? 'Today' : dayLabel(d)}, ${clock(t)}`
  }
  return (
    <Sheet title="Alerts" onClose={onClose}>
      <div className="grid gap-5">
        <section aria-label="Now">
          <h3 className="font-hand mb-1 px-1 text-teal">Now</h3>
          {now.length ? <ul className="shadow-card rounded-card bg-card">{now.map((a) => <Row key={a.key} alert={a} onGo={go} />)}</ul> : (
            <p className="flex items-center gap-2 rounded-card bg-card px-4 py-4 font-semibold"><span className="text-teal"><Icon name="check" size={20} /></span>Nothing needs you right now.</p>
          )}
        </section>
        {soon.length > 0 && (
          <section aria-label="Coming up">
            <h3 className="font-hand mb-1 px-1 text-teal">Coming up this week</h3>
            <ul className="shadow-card rounded-card bg-card">{soon.map((a) => <Row key={a.key} alert={a} when={when(a)} onGo={go} />)}</ul>
          </section>
        )}
        <section aria-label="This phone">
          <h3 className="font-hand mb-1 px-1 text-teal">This phone</h3>
          <ThisPhone who={who} />
        </section>
        <Kinds person={person} onSave={onSave} />
      </div>
    </Sheet>
  )
}

/** How many alerts need attention, for the dot on the bell. */
export const alertCount = (trip: Trip, person: Person | undefined, opts: AlertOptions) =>
  dueAlerts(trip, opts).filter((a) => !person || person.alerts[a.kind]).length
