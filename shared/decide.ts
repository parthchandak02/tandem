// What the two of you still have to settle: which stay at each stop, and who agreed to what.

import { nights, stayCost } from './budget'
import type { DataTab } from './format'
import type { Stay, Trip } from './trip'

export type StayState = 'booked' | 'agreed' | 'adopt' | 'split' | 'waiting' | 'yours'

export interface StayChoice {
  base: string
  checkIn: string
  nights: number
  options: Stay[]
  plan: Stay | null
  /** The stay both people voted for, when they agree. */
  agreed: Stay | null
  state: StayState
}

export function stayChoices(trip: Trip, who: string): StayChoice[] {
  const bases = new Map<string, Stay[]>()
  for (const s of trip.stays) bases.set(s.base, [...(bases.get(s.base) ?? []), s])
  const rank = (s: Stay) => (s.pick === 'Pick' ? 0 : s.pick === 'Backup' ? 1 : 2)
  return [...bases.entries()]
    .map(([base, stays]) => {
      const options = [...stays].sort((a, b) => rank(a) - rank(b))
      const plan = options.find((s) => s.pick === 'Pick') ?? null
      const booked = !!plan && trip.bookings.some((b) => b.id === plan.bookingId && b.booked)
      const agreed = options.find((s) => trip.travellers.length > 0 && trip.travellers.every((t) => s.votes.includes(t))) ?? null
      const voted = (name: string) => options.some((s) => s.votes.includes(name))
      const everyone = trip.travellers.every(voted)
      const state: StayState = booked ? 'booked' : agreed ? (agreed.id === plan?.id ? 'agreed' : 'adopt') : everyone ? 'split' : voted(who) ? 'waiting' : 'yours'
      return { base, checkIn: plan?.checkIn ?? options[0].checkIn, nights: nights(plan ?? options[0]), options, plan, agreed, state }
    })
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
}

export interface CellEdit {
  tab: DataTab
  rowId: string
  column: string
  value: string
}

/** Every cell that has to change for this stay to become the plan, so nights and bookings follow it. */
export function choosePick(trip: Trip, stay: Stay): CellEdit[] {
  const old = trip.stays.find((s) => s.base === stay.base && s.pick === 'Pick')
  if (old?.id === stay.id) return []
  const edits: CellEdit[] = [{ tab: 'Stays', rowId: stay.id, column: 'Pick', value: 'Pick' }]
  if (!old) return edits
  edits.push({ tab: 'Stays', rowId: old.id, column: 'Pick', value: 'Backup' })
  for (const d of trip.days) if (d.nightAt === old.id) edits.push({ tab: 'Days', rowId: d.id, column: 'Night at', value: stay.id })
  if (old.bookingId) {
    edits.push({ tab: 'Stays', rowId: stay.id, column: 'Booking ID', value: old.bookingId })
    edits.push({ tab: 'Stays', rowId: old.id, column: 'Booking ID', value: '' })
    edits.push({ tab: 'Bookings', rowId: old.bookingId, column: 'What', value: stay.place })
    edits.push({ tab: 'Bookings', rowId: old.bookingId, column: 'Cost total', value: String(stayCost(stay)) })
    edits.push({ tab: 'Bookings', rowId: old.bookingId, column: 'Currency', value: stay.currency })
    edits.push({ tab: 'Bookings', rowId: old.bookingId, column: 'Link', value: stay.link })
  }
  return edits
}
