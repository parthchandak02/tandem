// A day's optional plans: things you may or may not do, kept off the timeline in their own card
// under it. Each shows as a dashed circle, the same as optional on the key and the map. Tap one for
// its details; the plus puts it on the timeline.
import { clock } from '../../shared/time'
import type { Item } from '../../shared/trip'
import { Icon } from './Icon'
import { Info } from './Info'
import { PLAN_ICON, StateCircle } from './ItemRow'

/** A hint of when, if the plan has one: a time, or a part of the day. */
const when = (i: Item) => (i.start ? clock(i.start) : i.slot)

export function OptionalList({ items, onOpen, onPlanIn, compact = false }: {
  items: Item[]
  onOpen: (item: Item) => void
  /** Moves the plan onto the day's timeline. */
  onPlanIn: (item: Item) => void
  compact?: boolean
}) {
  if (!items.length) return null
  return (
    <section aria-label="Optional" className={compact ? 'mt-2' : 'mt-3'}>
      <h2 className="mb-1 flex items-center gap-1 px-1 text-[13px] font-bold text-muted">
        Optional <span className="font-semibold">{items.length}</span>
        <Info label="About optional plans">Maybe, if there's time or energy. They stay off the timeline, the reminders and the budget until you add one with +.</Info>
      </h2>
      <ul className="rounded-card border-2 border-dashed border-line">
        {items.map((i) => (
          <li key={i.id} data-row={i.id} className="flex items-center border-b-2 border-dashed border-line last:border-b-0">
            <button data-open onClick={() => onOpen(i)} className="press flex min-h-12 min-w-0 flex-1 items-center gap-3 py-1.5 pl-3 text-left">
              <StateCircle state="optional" icon={PLAN_ICON[i.kind] ?? 'flag'} size="size-8" />
              <span className="min-w-0 flex-1">
                <span className="block truncate leading-snug font-semibold">{i.plan}</span>
                {(when(i) || i.where) && <span className="block truncate text-[13px] font-medium text-muted">{[when(i), i.where].filter(Boolean).join(' · ')}</span>}
              </span>
            </button>
            <button data-edit onClick={() => onPlanIn(i)} aria-label={`Add ${i.plan} to the day`} className="press flex size-12 shrink-0 items-center justify-center text-quiet">
              <span className="flex size-8 items-center justify-center rounded-full border-2 border-quiet"><Icon name="plus" size={16} /></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
