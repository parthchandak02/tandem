// Slides up from any item. The day's items sit side by side, so a swipe moves to the next one
// using the browser's own scroll snapping. Swipe down on the handle, Escape or the backdrop closes.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { itemCost } from '../../shared/budget'
import { ENUMS } from '../../shared/format'
import { dayLabel, itemDate, whenLabel } from '../../shared/time'
import { toHome, type Item, type Trip } from '../../shared/trip'
import { Chip } from './Chip'

export type Edit = (item: Item, column: string, value: string) => void

const mapsLink = (item: Item) =>
  item.mapsUrl || `https://maps.apple.com/?q=${encodeURIComponent(item.where || item.plan)}`

const button = 'flex min-h-11 items-center justify-center rounded-xl border border-line text-[15px] font-medium'
const field = 'mt-1 min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-base text-ink'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm text-muted">
      {label}
      {children}
    </label>
  )
}

/** Saves on blur, no Save button. Keyed by value so a synced change shows up. */
function Text({ value, onSave, type = 'text', multiline }: { value: string; onSave: (v: string) => void; type?: string; multiline?: boolean }) {
  const save = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.target.value !== value) onSave(e.target.value)
  }
  return multiline ? (
    <textarea key={value} defaultValue={value} onBlur={save} rows={3} className={`${field} py-2`} />
  ) : (
    <input key={value} defaultValue={value} onBlur={save} type={type} step={type === 'number' ? 'any' : undefined} className={field} />
  )
}

function Editor({ item, onEdit }: { item: Item; onEdit: Edit }) {
  return (
    <div className="mt-4 space-y-3">
      <Field label="Plan"><Text value={item.plan} onSave={(v) => onEdit(item, 'Plan', v)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start"><Text type="time" value={item.start} onSave={(v) => onEdit(item, 'Start', v)} /></Field>
        <Field label="End"><Text type="time" value={item.end} onSave={(v) => onEdit(item, 'End', v)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status">
          <select value={item.status} onChange={(e) => onEdit(item, 'Status', e.target.value)} className={field}>
            {ENUMS.status.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Cost for both">
          <Text type="number" value={item.costTotal === null ? '' : String(item.costTotal)} onSave={(v) => onEdit(item, 'Cost total', v)} />
        </Field>
      </div>
      <Field label="Where"><Text value={item.where} onSave={(v) => onEdit(item, 'Where', v)} /></Field>
      <Field label="Notes"><Text multiline value={item.notes} onSave={(v) => onEdit(item, 'Notes', v)} /></Field>
      <Field label="Plan B"><Text value={item.planB} onSave={(v) => onEdit(item, 'Plan B', v)} /></Field>
    </div>
  )
}

function Page({ trip, item, onTick, onEdit }: { trip: Trip; item: Item; onTick: (i: Item) => void; onEdit: Edit }) {
  const [editing, setEditing] = useState(false)
  const cost = itemCost(trip, item)
  const booking = trip.bookings.find((b) => b.id === item.bookingId)

  return (
    <article className="w-full shrink-0 snap-center snap-always overflow-y-auto px-5" aria-label={item.plan}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted">
          {dayLabel(itemDate(trip, item))}, {whenLabel(item)}
        </p>
        <button onClick={() => setEditing(!editing)} className="-mt-2 min-h-11 px-1 text-sm font-medium text-accent">
          {editing ? 'Done editing' : 'Edit'}
        </button>
      </div>

      {editing ? (
        <Editor item={item} onEdit={onEdit} />
      ) : (
        <>
          <h2 className="font-serif text-2xl leading-tight">{item.plan}</h2>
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
            <a href={mapsLink(item)} target="_blank" rel="noreferrer" className={button}>Directions</a>
            {item.link && <a href={item.link} target="_blank" rel="noreferrer" className={button}>Open link</a>}
          </div>
        </>
      )}

      <button onClick={() => onTick(item)} className="mt-2 mb-3 min-h-12 w-full rounded-xl bg-accent font-medium text-on-accent">
        {item.done ? 'Mark not done' : 'Mark done'}
      </button>
      {item.updatedBy && <p className="pb-4 text-center text-xs text-muted">Last edited by {item.updatedBy}</p>}
    </article>
  )
}

export function ItemSheet({ trip, items, startId, onClose, onTick, onEdit }: {
  trip: Trip
  items: Item[]
  startId: string
  onClose: () => void
  onTick: (item: Item) => void
  onEdit: Edit
}) {
  const pager = useRef<HTMLDivElement>(null)
  const touchY = useRef(0)
  const [index, setIndex] = useState(() => Math.max(items.findIndex((i) => i.id === startId), 0))

  const go = (i: number) => {
    const el = pager.current
    if (el) el.scrollTo({ left: el.clientWidth * i, behavior: 'smooth' })
  }

  useLayoutEffect(() => {
    if (pager.current) pager.current.scrollLeft = pager.current.clientWidth * index
    // Only the opening position; after that the user's swipe owns it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight') go(Math.min(index + 1, items.length - 1))
      if (e.key === 'ArrowLeft') go(Math.max(index - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, items.length, onClose])

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Activity details"
        onClick={(e) => e.stopPropagation()}
        className="safe-bottom mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-card"
      >
        <div
          className="flex shrink-0 flex-col items-center pt-3 pb-2"
          onTouchStart={(e) => (touchY.current = e.touches[0].clientY)}
          onTouchEnd={(e) => e.changedTouches[0].clientY - touchY.current > 50 && onClose()}
        >
          <div className="h-1 w-10 rounded-full bg-line" />
          {items.length > 1 && (
            <p className="mt-2 text-xs text-muted" aria-live="polite">
              {index + 1} of {items.length} today, swipe for more
            </p>
          )}
        </div>
        <div
          ref={pager}
          onScroll={(e) => {
            const el = e.currentTarget
            setIndex(Math.round(el.scrollLeft / el.clientWidth))
          }}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        >
          {items.map((i) => (
            <Page key={i.id} trip={trip} item={i} onTick={onTick} onEdit={onEdit} />
          ))}
        </div>
      </div>
    </div>
  )
}
