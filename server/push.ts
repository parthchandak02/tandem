// Sends reminders to phones. Every few minutes it works out what's due for each phone, in that
// phone's own time zone, and sends anything not sent before. It also tells the other traveller
// straight away when someone books something.

import { sendNotification, setVapidDetails } from 'web-push'
import { allAlerts, type Alert } from '../shared/alerts'
import type { Change } from '../shared/changes'
import { parseTrip } from '../shared/trip'
import type { Store, PushSub } from './store'
import type { WeatherService } from './weather'

/** A reminder this late is no longer worth a buzz, like a morning one when the phone was off all day. */
const STALE_MS = 6 * 60 * 60_000

export interface PushMessage {
  title: string
  body: string
  url: string
  tag: string
}

type Sender = (sub: PushSub['sub'], message: PushMessage) => Promise<void>

export class PushService {
  private send: Sender

  constructor(private store: Store, private weather: WeatherService | null, keys: { publicKey: string; privateKey: string; subject: string } | null, send?: Sender) {
    if (send) this.send = send
    else if (keys) {
      setVapidDetails(keys.subject, keys.publicKey, keys.privateKey)
      this.send = async (sub, message) => void (await sendNotification(sub, JSON.stringify(message), { TTL: 6 * 60 * 60, urgency: 'normal' }))
    } else this.send = async () => {}
  }

  /** Sends one message, and forgets a phone that has turned notifications off. */
  private async deliver(s: PushSub, message: PushMessage): Promise<boolean> {
    try {
      await this.send(s.sub, message)
      return true
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) this.store.deletePushSub(s.endpoint)
      else {
        const reason = status != null ? `HTTP ${status}` : e instanceof Error ? e.message : String(e)
        console.error('push', s.who, message.tag, `delivery failed: ${reason}`)
      }
      return false
    }
  }

  test(endpoint: string): Promise<boolean> {
    const s = this.store.pushSubs().find((x) => x.endpoint === endpoint)
    if (!s) return Promise.resolve(false)
    return this.deliver(s, { title: 'Notifications are on', body: `Tandem will remind you here, ${s.who}.`, url: '#Today', tag: 'test' })
  }

  /** What each phone should get right now. Exposed for tests. */
  dueFor(s: PushSub, now: number): Alert[] {
    const person = this.store.person(s.who)
    return this.store.listTrips().flatMap((t) => {
      const doc = this.store.getDoc(t.id, new Date(now).toISOString())
      if (!doc) return []
      const trip = parseTrip(doc)
      if (!trip.travellers.includes(s.who)) return []
      return allAlerts(trip, { now, zone: s.zone, weather: this.weather?.read(trip.id), unit: 'F' })
        .filter((a) => person.alerts[a.kind] && a.at <= now && now - a.at < STALE_MS && now < a.until)
    })
  }

  async run(now = Date.now()): Promise<number> {
    let sent = 0
    for (const s of this.store.pushSubs()) {
      for (const a of this.dueFor(s, now)) {
        if (!this.store.markSent(s.endpoint, a.key)) continue
        if (await this.deliver(s, { title: a.title, body: a.body, url: a.url, tag: a.key })) sent++
        else this.store.unmarkSent(s.endpoint, a.key)
      }
    }
    return sent
  }

  /** Someone ticked a booking: tell the other traveller, unless they've turned that off. */
  async onChanges(tripId: string, who: string, changes: Change[]) {
    const booked = changes.filter((c) => c.op === 'set' && c.tab === 'Bookings' && c.column === 'Booked' && c.newValue === 'TRUE')
    if (!booked.length) return
    const doc = this.store.getDoc(tripId, new Date().toISOString())
    if (!doc) return
    const trip = parseTrip(doc)
    // Claude writes as "Claude for Richa", so the person behind it still counts as the booker.
    const person = trip.travellers.find((n) => who === n || who.endsWith(` for ${n}`)) ?? who
    for (const c of booked) {
      const b = trip.bookings.find((x) => x.id === c.rowId)
      if (!b) continue
      for (const s of this.store.pushSubs().filter((x) => x.who !== person && trip.travellers.includes(x.who) && this.store.person(x.who).alerts.partner)) {
        const key = `partner:${b.id}`
        if (!this.store.markSent(s.endpoint, key)) continue
        await this.deliver(s, { title: `${person} booked ${b.what}`, body: b.confirmation ? `Confirmation ${b.confirmation}.` : 'Tap to see it in Tandem.', url: '#Lists/Bookings', tag: key })
      }
    }
  }

  start(intervalMs = 5 * 60_000): () => void {
    const tick = () => void this.run().catch((e) => console.error('push run', String(e)))
    tick()
    const timer = setInterval(tick, intervalMs)
    return () => clearInterval(timer)
  }
}
