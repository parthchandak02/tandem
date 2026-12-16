// Slides up from any item, with the day's items as a deck of cards. Swipe a card away to move on;
// on the trip, a swipe right also finishes it. Swipe down on the handle, Escape or the backdrop closes.
import { RateIt } from './Rating'
import { BookingFacts } from './BookingFacts'
import { VIEW } from '../lib/view'
import { useEffect, useRef, useState } from 'react'
import { itemCost } from '../../shared/budget'
import { ENUMS } from '../../shared/format'
import { mealOf, mixOf } from '../../shared/balance'
import { MIX_COLOR } from './Balance'
import { docsFor } from '../../shared/documents'
import { directionsUrl } from '../../shared/map'
import { dayLabel, itemDate, whenLabel } from '../../shared/time'
import { parseMapLink, SHORT_LINK_HOSTS, type LinkedPlace } from '../../shared/maplink'
import type { Booking as TripBooking, Item, Trip, TripDocument } from '../../shared/trip'
import { Amount } from './Amount'
import { Chip } from './Chip'
import { Choice, dayOptions } from './Choice'
import { DocLinks } from './Documents'
import { Icon } from './Icon'
import { SwipeCard, type Dir, type SwipeHandle } from './SwipeCard'
import { DayArt } from './DayArt'
import { dayArt, sceneOf } from '../../shared/dayArt'

export type Edit = (item: Item, column: string, value: string) => void
export interface PlaceActions {
  onLinkPlace: (item: Item, place: LinkedPlace) => void
  onDropPin: (item: Item) => void
}
/** Opens a linked file, and Book next at a booking. */
export interface DocActions {
  onDoc?: (d: TripDocument) => void
  onBookFlow?: (bookingId?: string) => void
}

const UNDO_MS = 5000

const button = 'press flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-line text-[15px] font-bold'
const field = 'mt-1 min-h-12 w-full rounded-2xl border-2 border-line bg-paper px-3 text-base font-medium text-ink'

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

function PlaceField({ trip, item, places }: { trip: Trip; item: Item; places?: PlaceActions }) {
  const [error, setError] = useState('')
  const place = trip.places.find((p) => p.id === item.placeId)
  if (!places) return null
  const read = async (raw: string) => {
    setError('')
    if (!raw.trim()) return
    let link = raw.trim()
    try {
      if (!VIEW && SHORT_LINK_HOSTS.includes(new URL(link).hostname)) {
        const res = await fetch(`/api/resolve-link?url=${encodeURIComponent(link)}`)
        link = res.ok ? ((await res.json()) as { url: string }).url : ''
      }
    } catch {
      link = ''
    }
    const found = link ? parseMapLink(link) : null
    if (found) places.onLinkPlace(item, { ...found, name: found.name || item.plan })
    else setError("That link has no spot in it. Try a link to the place itself, or drop a pin.")
  }
  return (
    <div className="rounded-2xl border-2 border-dashed border-line p-3">
      <p className="text-sm text-muted">Place</p>
      <p className="font-semibold">{place ? place.name : 'No pin yet'}</p>
      <input
        aria-label="Paste a Google or Apple Maps link"
        placeholder="Paste a Google or Apple Maps link"
        autoComplete="off"
        onPaste={(e) => void read(e.clipboardData.getData('text'))}
        onBlur={(e) => void read(e.target.value)}
        className={`${field} text-sm`}
      />
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hot">{error}</p>}
      <button onClick={() => places.onDropPin(item)} className="press mt-2 flex min-h-11 items-center gap-1.5 text-sm font-bold text-teal"><Icon name="pin" size={18} />{place ? 'Move the pin on the map' : 'Drop a pin on the map'}</button>
    </div>
  )
}

function Editor({ trip, item, onEdit, places }: { trip: Trip; item: Item; onEdit: Edit; places?: PlaceActions }) {
  const moveTo = (day: string) => {
    const target = trip.days.find((d) => String(d.day) === day)
    if (!target) return
    onEdit(item, 'Day', day)
    onEdit(item, 'Date', target.date)
  }
  return (
    <div className="mt-4 space-y-3">
      <Field label="Plan"><Text value={item.plan} onSave={(v) => onEdit(item, 'Plan', v)} /></Field>
      <Field label="Day">
        <Choice label="Day" hideLabel value={String(item.day)} onChange={moveTo} options={dayOptions(trip.days, dayLabel)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start"><Text type="time" value={item.start} onSave={(v) => onEdit(item, 'Start', v)} /></Field>
        <Field label="End"><Text type="time" value={item.end} onSave={(v) => onEdit(item, 'End', v)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status">
          <Choice label="Status" hideLabel variant="list" value={item.status} onChange={(v) => onEdit(item, 'Status', v)} options={ENUMS.status.map((s) => ({ value: s, label: s }))} />
        </Field>
        <Field label="Cost for both">
          <Text type="number" value={item.costTotal === null ? '' : String(item.costTotal)} onSave={(v) => onEdit(item, 'Cost total', v)} />
        </Field>
      </div>
      <Field label="Counts as">
        <Choice label="Counts as" hideLabel value={mixOf(item) ?? ''} onChange={(v) => onEdit(item, 'Mix', v)} options={ENUMS.mix.map((m) => ({ value: m, label: m }))} />
      </Field>
      {(item.kind === 'Meal' || mealOf(item)) && (
        <Field label="Meal">
          <Choice label="Meal" hideLabel value={mealOf(item) ?? ''} onChange={(v) => onEdit(item, 'Meal', v)} options={ENUMS.meal.map((m) => ({ value: m, label: m }))} />
        </Field>
      )}
      <Field label="Where"><Text value={item.where} onSave={(v) => onEdit(item, 'Where', v)} /></Field>
      <PlaceField trip={trip} item={item} places={places} />
      <Field label="Notes"><Text multiline value={item.notes} onSave={(v) => onEdit(item, 'Notes', v)} /></Field>
      <Field label="Plan B"><Text value={item.planB} onSave={(v) => onEdit(item, 'Plan B', v)} /></Field>
      <button onClick={() => onEdit(item, 'Deleted', 'TRUE')} className="press min-h-11 w-full text-sm font-bold text-hot">Delete this</button>
    </div>
  )
}

/** What the plan counts as in the day's balance, one tap to change. A guess from the kind shows until someone picks. */
function CountsAs({ item, onEdit }: { item: Item; onEdit: Edit }) {
  const now = mixOf(item)
  return (
    <div className="mt-3">
      <p className="text-[12px] font-bold text-muted">Counts as{!item.mix && now ? ' (a guess, tap to set)' : ''}</p>
      <div role="radiogroup" aria-label="Counts as" className="mt-1 grid grid-cols-4 gap-1.5">
        {ENUMS.mix.map((m) => {
          const on = m === now
          return (
            <button key={m} data-edit role="radio" aria-checked={on} disabled={VIEW} onClick={() => !on && onEdit(item, 'Mix', m)}
              className={`press flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 text-[13px] font-bold ${on ? 'text-ink' : 'border-line text-muted'}`}
              style={on ? { borderColor: MIX_COLOR[m], background: `color-mix(in oklab, ${MIX_COLOR[m]} 22%, transparent)` } : undefined}>
              <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ background: MIX_COLOR[m] }} />{m}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Below the booking's facts: the Book action while it isn't booked, and the plan's files. */
function Booking({ trip, item, booking, onDoc, onBookFlow }: { trip: Trip; item: Item; booking?: TripBooking } & DocActions) {
  const docs = docsFor(trip, ...[item.id, booking?.id].filter((x): x is string => Boolean(x)))
  const book = booking && !booking.booked && onBookFlow
  if (!book && !(onDoc && docs.length)) return null
  return (
    <div className="mt-3 space-y-2">
      {book && <button data-edit onClick={() => onBookFlow(booking.id)} className="press flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-hot px-4 text-sm font-bold text-white"><Icon name="ticket" size={17} />Book</button>}
      {onDoc && <DocLinks docs={docs} onOpen={onDoc} />}
    </div>
  )
}

export function Page({ trip, item, onTick, onDone, onEdit, onSwap, places, onDoc, onBookFlow }: { trip: Trip; item: Item; onTick: (i: Item) => void; onDone?: () => void; onEdit: Edit; onSwap: (i: Item) => void; places?: PlaceActions } & DocActions) {
  const [editing, setEditing] = useState(false)
  const cost = itemCost(trip, item)
  const booking = trip.bookings.find((b) => b.id === item.bookingId) ?? trip.bookings.find((b) => b.itemIds.includes(item.id))

  return (
    <article className="scroller min-h-0 flex-1 px-4" aria-label={item.plan}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-muted">
          {dayLabel(itemDate(trip, item))}, {whenLabel(item, trip.timeZone)}
        </p>
        <button data-edit onClick={() => setEditing(!editing)} className="press -mt-2.5 min-h-11 px-1 text-sm font-bold text-teal">
          {editing ? 'Done editing' : 'Edit'}
        </button>
      </div>

      {editing ? (
        <Editor trip={trip} item={item} onEdit={onEdit} places={places} />
      ) : (
        <>
          <h2 className="text-[24px] leading-[1.1] font-extrabold tracking-tight">{item.plan}</h2>
          <p className="mt-1 font-medium text-muted">{[whenLabel(item, trip.timeZone), item.where].filter(Boolean).join(' · ')}</p>
          <div className="mt-3 flex gap-2">
            {/* A booked plan says so once, in its booking panel below. */}
            {!booking && <Chip label={item.status} />}
            <Chip label={item.energy} />
          </div>
          {!VIEW && item.kind !== 'Meal' && item.kind !== 'Alternative' && <CountsAs item={item} onEdit={onEdit} />}
          {item.done && <div className="mt-3"><RateIt item={item} onRate={(n) => onEdit(item, 'Rating', n ? String(n) : '')} onReview={(text) => onEdit(item, 'Review', text)} /></div>}
          {booking ? <BookingFacts trip={trip} booking={booking} now={Date.now()} /> : cost > 0 && (
            <p className="mt-3 text-[15px]">
              <Amount trip={trip} amount={cost} currency={item.currency} className="font-bold" /> for both
            </p>
          )}
          <Booking trip={trip} item={item} booking={booking} onDoc={onDoc} onBookFlow={onBookFlow} />
          {item.notes && <p className="mt-3 text-[15px] leading-relaxed whitespace-pre-line">{item.notes}</p>}
          {item.planB && (
            <div className="mt-3 rounded-2xl border-2 border-dashed border-line p-3">
              <p className="font-hand text-xl leading-none text-teal">Plan B</p>
              <p className="mt-1 text-[15px] font-medium">{item.planB}</p>
              <button data-edit onClick={() => onSwap(item)} className="press mt-2 flex min-h-11 items-center gap-2 text-sm font-bold text-teal">
                <Icon name="swap" size={18} /> Swap to Plan B
              </button>
            </div>
          )}
          <div className={`mt-4 grid gap-2 ${item.link ? 'grid-cols-2' : ''}`}>
            <a href={directionsUrl(trip, item)} target="_blank" rel="noreferrer" className={button}><Icon name="directions" size={18} />Directions</a>
            {item.link && <a href={item.link} target="_blank" rel="noreferrer" className={button}><Icon name="link" size={18} />Open link</a>}
          </div>
        </>
      )}

      <button data-edit onClick={() => (onDone ? onDone() : onTick(item))} className="press mt-2 mb-3 min-h-[52px] w-full rounded-2xl bg-teal font-bold text-on-teal">
        {item.done ? 'Mark not done' : 'Mark done'}
      </button>
      {item.updatedBy && !VIEW && <p className="pb-4 text-center text-xs text-muted">Last edited by {item.updatedBy}</p>}
    </article>
  )
}

/** The view-only copy's whole answer to a tap (Parth, 16 Dec 2026): one small card with the plan's
 * drawing, when and where, its note and a way to get there. No deck, no edits, nothing to manage. */
function Peek({ trip, item, onClose }: { trip: Trip; item: Item; onClose: () => void }) {
  const day = trip.days.find((d) => d.day === item.day)
  const scene = sceneOf(`${item.plan} ${item.kind}`) ?? (day ? dayArt(trip, day).scene : 'peaks')
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="scrim fixed inset-0 z-30 flex flex-col justify-end bg-black/50 p-3 md:justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={item.plan} onClick={(e) => e.stopPropagation()} className="sheet pb-safe mx-auto w-full max-w-md overflow-hidden rounded-sheet bg-card shadow-sheet">
        <div className="relative h-28">
          <DayArt scene={scene} className="absolute inset-0" />
          <span className="absolute top-2 right-2"><button onClick={onClose} aria-label="Close" className="press tap-44 flex size-9 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm"><Icon name="close" size={16} /></button></span>
        </div>
        <div className="px-4 pt-3 pb-4">
          <p className="text-sm font-semibold text-muted">{dayLabel(itemDate(trip, item))}, {whenLabel(item, trip.timeZone)}</p>
          <h2 className="mt-0.5 text-[24px] leading-[1.1] font-semibold tracking-tight">{item.plan}</h2>
          {item.where && <p className="mt-1 font-medium text-muted">{item.where}</p>}
          {item.notes && <p className="mt-3 line-clamp-4 text-[15px] leading-relaxed whitespace-pre-line">{item.notes}</p>}
          <a href={directionsUrl(trip, item)} target="_blank" rel="noreferrer" className={`${button} mt-4`}><Icon name="directions" size={18} />Directions</a>
        </div>
      </div>
    </div>
  )
}

export function ItemSheet(props: Parameters<typeof FullSheet>[0]) {
  if (VIEW) {
    const item = props.items.find((i) => i.id === props.startId) ?? props.items[0]
    return item ? <Peek trip={props.trip} item={item} onClose={props.onClose} /> : null
  }
  return <FullSheet {...props} />
}

function FullSheet({ trip, items, startId, completes: canComplete = false, onClose, onTick, onEdit, onSwap, places, onDoc, onBookFlow }: {
  trip: Trip
  items: Item[]
  startId: string
  /** On the trip itself, a swipe right finishes the card. While planning it only browses. */
  completes?: boolean
  onClose: () => void
  onTick: (item: Item) => void
  onEdit: Edit
  onSwap: (item: Item) => void
  places?: PlaceActions
} & DocActions) {
  // Swiping a card done is an edit, so the view-only copy only browses.
  const completes = canComplete && !VIEW
  const sheet = useRef<HTMLDivElement>(null)
  const swiper = useRef<SwipeHandle>(null)
  const startY = useRef(0)
  const [closing, setClosing] = useState(false)
  const [index, setIndex] = useState(() => Math.max(items.findIndex((i) => i.id === startId), 0))
  const [undo, setUndo] = useState<Item | null>(null)
  const last = items.length - 1
  const item = items[Math.min(index, last)]

  const close = () => {
    setClosing(true)
    setTimeout(onClose, 200)
  }

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [undo])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, last))
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last])

  const can = (dir: Dir) => completes || (dir === 'left' ? index < last : index > 0)
  const swiped = (dir: Dir) => {
    if (!completes) return setIndex(index + (dir === 'left' ? 1 : -1))
    if (dir === 'right' && !item.done) {
      onTick(item)
      setUndo(item)
    }
    if (index === last) close()
    else setIndex(index + 1)
  }

  const drag = (y: number) => {
    if (sheet.current) sheet.current.style.transform = `translateY(${Math.max(y - startY.current, 0)}px)`
  }
  const release = (y: number) => {
    if (!sheet.current) return
    if (y - startY.current > 90) return close()
    sheet.current.style.transition = 'transform .28s cubic-bezier(.22,1,.36,1)'
    sheet.current.style.transform = ''
    setTimeout(() => sheet.current && (sheet.current.style.transition = ''), 300)
  }

  // Moving the only item to another day empties this deck.
  if (!item) return null
  const under = items[index + 1] ?? items[index - 1]
  // Dropping a pin happens on the map, so the sheet gets out of the way first.
  const pinning = places && { ...places, onDropPin: (i: Item) => { onClose(); places.onDropPin(i) } }
  const hint = completes ? 'swipe right when done, left for later' : 'swipe for more'

  return (
    <div className={`scrim fixed inset-0 z-30 flex flex-col justify-end bg-black/50 md:justify-center ${closing ? 'closing' : ''}`} onClick={close}>
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label="Activity details"
        onClick={(e) => e.stopPropagation()}
        className={`sheet pb-safe mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-sheet bg-paper md:rounded-sheet ${closing ? 'closing' : ''}`}
      >
        <div
          className="flex shrink-0 touch-none flex-col items-center pt-3 pb-2"
          onTouchStart={(e) => (startY.current = e.touches[0].clientY)}
          onTouchMove={(e) => drag(e.touches[0].clientY)}
          onTouchEnd={(e) => release(e.changedTouches[0].clientY)}
        >
          <div className="h-1.5 w-11 rounded-full bg-line" />
          {undo ? (
            <button
              onClick={() => {
                onTick({ ...undo, done: true })
                setUndo(null)
              }}
              className="press mt-1 min-h-11 text-sm font-bold text-teal"
            >
              Done. Undo
            </button>
          ) : (
            items.length > 1 && (
              <p className="mt-2 text-xs font-semibold text-muted" aria-live="polite">
                {index + 1} of {items.length} today, {hint}
              </p>
            )
          )}
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col px-2.5 pb-2.5">
          {under && (
            <div aria-hidden className="absolute inset-x-4 top-2 -bottom-1 overflow-hidden rounded-card border-2 border-line bg-card px-4 pt-10 opacity-70">
              <p className="text-xl leading-tight font-extrabold">{under.plan}</p>
            </div>
          )}
          <SwipeCard
            key={item.id}
            ref={swiper}
            can={can}
            onSwipe={swiped}
            rightLabel={completes ? 'Done' : undefined}
            leftLabel={completes ? 'Later' : undefined}
            className="deck-rise shadow-card flex min-h-0 flex-col rounded-card border-2 border-line bg-card pt-4"
          >
            <Page trip={trip} item={item} onTick={onTick} onDone={completes && !item.done ? () => swiper.current?.fling('right') : undefined} onEdit={onEdit} onSwap={onSwap} places={pinning} onDoc={onDoc} onBookFlow={onBookFlow} />
          </SwipeCard>
        </div>
      </div>
    </div>
  )
}
