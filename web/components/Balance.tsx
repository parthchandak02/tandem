import type { ReactNode } from 'react'
// How a day is spent: a bar of hours and a count of its meals.
// Travel, adventure, exploring and rest each have their own colour, kept clear of the status colours.
import { hours, type DayBalance, type Mix } from '../../shared/balance'
import { Icon } from './Icon'
import { ENUMS } from '../../shared/format'

export const MIX_COLOR: Record<Mix, string> = { Travel: 'var(--travel)', Adventure: 'var(--adventure)', Explore: 'var(--explore)', Relax: 'var(--relax)' }
/** The mix colour for text and icons: deepened towards the ink so it stays readable. The hours on the
 * day bar and each plan's icon use this one value, so a category looks the same everywhere. */
export const mixInk = (m: Mix) => `color-mix(in oklab, ${MIX_COLOR[m]} 65%, var(--ink))`
/** A soft fill of the mix colour behind a plan's icon, so the category shows at a glance. */
export const mixWash = (m: Mix) => `color-mix(in oklab, ${MIX_COLOR[m]} 24%, var(--card))`
/** A full day is drawn as 12 hours, so a heavy day looks full and an overfull one runs to the edge. */
const DAY_SCALE = 12 * 60

/** How many meals are sorted: dotted grey for none, half green for one, solid green for two or more. */
export function MealCount({ n }: { n: number }) {
  const ring = n === 0 ? 'border-dashed border-muted text-muted' : n === 1 ? 'border-ok text-ok' : 'border-ok bg-ok text-on-ok'
  return (
    <span role="img" aria-label={n ? `${n} meal${n > 1 ? 's' : ''} planned` : 'No meals planned'} title={n ? `${n} meal${n > 1 ? 's' : ''} planned` : 'No meals planned'} className="inline-flex shrink-0 items-center gap-1">
      <span className={`relative flex size-6 items-center justify-center overflow-hidden rounded-full border-2 ${ring}`}>
        {n === 1 && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1/2 bg-ok/25" />}
        <span className="relative"><Icon name="meal" size={13} /></span>
      </span>
      {n > 0 && <span className="text-[12px] font-bold text-ok tabular-nums">×{n}</span>}
    </span>
  )
}

/** The line under a day's photo: hours by kind, the meal count, and the bar. */
export function DayBalanceBar({ b, children }: { b: DayBalance; children?: ReactNode }) {
  const parts = ENUMS.mix.filter((m) => b.minutes[m] > 0)
  const total = parts.reduce((n, m) => n + b.minutes[m], 0)
  return (
    <div className="grid gap-1.5 px-1 pb-2">
      <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
        <span className="flex min-w-0 flex-wrap gap-x-2 tabular-nums">
          {b.estimated && total > 0 && <span className="text-muted">About</span>}
          {parts.length ? parts.map((m) => <span key={m} style={{ color: mixInk(m) }}>{hours(b.minutes[m])} {m.toLowerCase()}</span>) : <span className="text-muted">Nothing timed yet</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2">{children}<MealCount n={b.meals} /></span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={parts.map((m) => `${hours(b.minutes[m])} ${m.toLowerCase()}`).join(', ') || 'Nothing timed yet'}>
        {parts.map((m) => <span key={m} style={{ width: `${Math.min(100, (100 * b.minutes[m]) / DAY_SCALE)}%`, background: MIX_COLOR[m] }} />)}
      </div>
    </div>
  )
}

/** The four colours, once, under the day strip. */
export function MixKey() {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5">
      {ENUMS.mix.map((m) => <span key={m} className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[2px]" style={{ background: MIX_COLOR[m] }} />{m}</span>)}
    </span>
  )
}
