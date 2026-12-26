// The top of To do: days to go. The To book list under it already shows how much is booked and
// has the Book next button, so neither is repeated here. It used to sit on the map in Plan mode;
// Parth dropped the modes on 25 Nov 2026.
import { daysUntil, localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'

export function Countdown({ trip, now }: { trip: Trip; now: number }) {
  const days = daysUntil(trip.startDate, localDate(now, trip.timeZone))
  if (days <= 0) return null
  return <p className="font-display mt-0.5 mb-2 text-[22px] leading-none font-extrabold tracking-tight">{days} days <span className="font-hand text-[22px] font-bold text-muted">to go</span></p>
}
