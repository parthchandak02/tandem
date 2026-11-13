// How a plan went: five stars and a line in your own words, asked once it's done. The stars show
// on the timeline afterwards, and Claude can read them to plan the next trip.
import { useState } from 'react'
import type { Item } from '../../shared/trip'
import { VIEW } from '../lib/view'
import { Icon } from './Icon'

const STARS = [1, 2, 3, 4, 5]
const WORDS = ['', 'Not great', 'OK', 'Good', 'Great', 'Loved it']

/** Small filled stars, for a row. */
export function Stars({ value, size = 12 }: { value: number | null; size?: number }) {
  if (!value) return null
  return (
    <span role="img" aria-label={`${value} of 5 stars`} className="inline-flex items-center gap-px text-sun">
      {STARS.slice(0, value).map((n) => <Icon key={n} name="star" size={size} filled />)}
    </span>
  )
}

/** Tap a star to rate; tap the same star again to clear it. The note saves when you leave it. */
export function RateIt({ item, onRate, onReview }: { item: Item; onRate: (stars: number) => void; onReview: (text: string) => void }) {
  const [note, setNote] = useState(false)
  if (VIEW) {
    return item.rating ? <p className="flex items-center gap-2 text-sm font-semibold text-muted"><Stars value={item.rating} size={16} />{WORDS[item.rating]}</p> : null
  }
  return (
    <section aria-label="How was it?" className="rounded-2xl border-2 border-dashed border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">How was it?</h3>
        {item.rating ? <span className="text-sm font-semibold text-muted">{WORDS[item.rating]}</span> : null}
      </div>
      <div role="radiogroup" aria-label="Stars" className="-mx-1 flex">
        {STARS.map((n) => {
          const on = (item.rating ?? 0) >= n
          return (
            <button key={n} role="radio" aria-checked={item.rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onRate(item.rating === n ? 0 : n)} className={`press flex size-11 items-center justify-center ${on ? 'text-sun' : 'text-line'}`}>
              <Icon name="star" size={26} filled={on} />
            </button>
          )
        })}
      </div>
      {item.review || note ? (
        <input
          autoFocus={note && !item.review}
          defaultValue={item.review}
          key={item.review}
          maxLength={280}
          placeholder="A line about it"
          aria-label="Review"
          onBlur={(e) => e.target.value.trim() !== item.review && onReview(e.target.value.trim())}
          className="mt-1 min-h-11 w-full rounded-xl border-2 border-line bg-paper px-3 font-medium text-ink"
        />
      ) : (
        <button onClick={() => setNote(true)} className="press min-h-10 text-sm font-bold text-teal">Add a note</button>
      )}
    </section>
  )
}
