// Where a plan stands, worked out once so the timeline, the key and the map always agree.
// Booked means the plan itself says so or a booking it belongs to is ticked as booked, so
// logging a booking turns its plans green without anyone touching each plan.
import type { Item, Trip } from './trip'

export type BookState = 'booked' | 'todo' | 'optional' | 'free' | 'alt'
export type PlanState = BookState | 'done'

export function bookState(trip: Trip, item: Item): BookState {
  if (item.kind === 'Alternative') return 'alt'
  const booking = trip.bookings.some((b) => b.booked && (b.id === item.bookingId || b.itemIds.includes(item.id)))
  if (item.status === 'Booked' || booking) return 'booked'
  if (item.status === 'To book' || item.status === 'Verify') return 'todo'
  if (item.status === 'Optional') return 'optional'
  return 'free'
}

export const planState = (trip: Trip, item: Item): PlanState => (item.done ? 'done' : bookState(trip, item))
