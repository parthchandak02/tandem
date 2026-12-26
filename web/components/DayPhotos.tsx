// The photos behind a day's card: one strip per place, in the day's order, the night's stay last.
import { dayPlacePhotos } from '../../shared/dayPhoto'
import { whenLabel } from '../../shared/time'
import type { Day, Trip } from '../../shared/trip'
import { PhotoStrip } from './PhotoStrip'
import { Sheet } from './Sheet'

export function DayPhotos({ trip, day, onClose }: { trip: Trip; day: Day; onClose: () => void }) {
  return (
    <Sheet title={day.title || `Day ${day.day}`} onClose={onClose}>
      <ul className="grid gap-3 pt-1">
        {dayPlacePhotos(trip, day).map((g) => (
          <li key={g.id} data-place-photos className="shadow-card overflow-hidden rounded-card bg-card">
            <PhotoStrip photos={g.photos} name={g.name} />
            <div className="flex items-baseline justify-between gap-3 px-3 py-2">
              <h3 className="min-w-0 truncate font-semibold">{g.name}</h3>
              <span className="shrink-0 text-[13px] font-medium text-muted">{g.night ? 'Night' : whenLabel(g.plans[0], trip.timeZone)}</span>
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
