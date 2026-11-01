import { useEffect } from 'react'
import { itemCost } from '../../shared/budget'
import { dayLabel, itemDate, whenLabel } from '../../shared/time'
import { toHome, type Item, type Trip } from '../../shared/trip'
import { Chip } from './Chip'

const mapsLink = (item: Item) =>
  item.mapsUrl || `https://maps.apple.com/?q=${encodeURIComponent(item.where || item.plan)}`

export function ItemSheet({ trip, item, onClose, onTick }: { trip: Trip; item: Item; onClose: () => void; onTick: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const cost = itemCost(trip, item)
  const booking = trip.bookings.find((b) => b.id === item.bookingId)

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.plan}
        onClick={(e) => e.stopPropagation()}
        className="safe-bottom mx-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-card px-5 pt-3"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <p className="text-sm text-muted">
          {dayLabel(itemDate(trip, item))}, {whenLabel(item)}
        </p>
        <h2 className="mt-1 font-serif text-2xl leading-tight">{item.plan}</h2>
        {item.where && <p className="mt-1 text-muted">{item.where}</p>}
        <div className="mt-3 flex gap-2">
          <Chip label={item.status} />
          <Chip label={item.energy} />
        </div>

        {cost > 0 && (
          <p className="mt-4 text-[15px]">
            {item.currency} {cost.toLocaleString()} for both, about {trip.homeCurrency}{' '}
            {Math.round(toHome(trip, cost, item.currency)).toLocaleString()}
          </p>
        )}
        {booking?.confirmation && <p className="mt-2 text-[15px]">Confirmation: {booking.confirmation}</p>}
        {item.notes && <p className="mt-4 text-[15px] leading-relaxed">{item.notes}</p>}
        {item.planB && (
          <div className="mt-4 rounded-xl border border-line p-3">
            <p className="text-xs font-medium text-muted">Plan B</p>
            <p className="mt-0.5 text-[15px]">{item.planB}</p>
          </div>
        )}

        <div className={`mt-5 grid gap-2 ${item.link ? 'grid-cols-2' : ''}`}>
          <a href={mapsLink(item)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center rounded-xl border border-line text-[15px] font-medium">
            Directions
          </a>
          {item.link && (
            <a href={item.link} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center rounded-xl border border-line text-[15px] font-medium">
              Open link
            </a>
          )}
        </div>
        <button onClick={onTick} className="mt-2 mb-4 min-h-12 w-full rounded-xl bg-accent font-medium text-on-accent">
          {item.done ? 'Mark not done' : 'Mark done'}
        </button>
        {item.updatedBy && <p className="pb-4 text-center text-xs text-muted">Last edited by {item.updatedBy}</p>}
      </div>
    </div>
  )
}
