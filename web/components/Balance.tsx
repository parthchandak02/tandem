// How a day is spent, as a bar of hours and two meal dots, and the whole trip as a chart of columns.
// Travel, adventure, exploring and rest each have their own colour, kept clear of the status colours.
import { hours, type DayBalance, type MealState, type Mix } from '../../shared/balance'
import { ENUMS } from '../../shared/format'

export const MIX_COLOR: Record<Mix, string> = { Travel: 'var(--travel)', Adventure: 'var(--adventure)', Explore: 'var(--explore)', Relax: 'var(--relax)' }
/** A full day is drawn as 12 hours, so a heavy day looks full and an overfull one runs to the edge. */
const DAY_SCALE = 12 * 60

const MEAL_WORDS: Record<MealState, string> = { planned: 'planned', included: 'included', open: 'not sorted' }

function Dot({ state, size = 11 }: { state: MealState; size?: number }) {
  const style = { width: size, height: size }
  if (state === 'planned') return <span style={style} className="inline-block rounded-full border-2 border-ink bg-ink" />
  if (state === 'included') return <span style={{ ...style, background: 'linear-gradient(90deg, var(--ink) 50%, transparent 50%)' }} className="inline-block rounded-full border-2 border-ink" />
  return <span style={style} className="inline-block rounded-full border-2 border-muted" />
}

export function MealDots({ b, size }: { b: DayBalance; size?: number }) {
  const say = (meal: string, state: MealState, note: string) => `${meal} ${MEAL_WORDS[state]}${note ? `: ${note}` : ''}`
  return (
    <span className="inline-flex items-center gap-1" role="img" aria-label={`${say('Lunch', b.lunch, b.lunchNote)}. ${say('Dinner', b.dinner, b.dinnerNote)}.`} title={`${say('Lunch', b.lunch, b.lunchNote)}\n${say('Dinner', b.dinner, b.dinnerNote)}`}>
      <Dot state={b.lunch} size={size} /><Dot state={b.dinner} size={size} />
    </span>
  )
}

/** The line under a day's photo: hours by kind, the meal dots, and the bar. */
export function DayBalanceBar({ b }: { b: DayBalance }) {
  const parts = ENUMS.mix.filter((m) => b.minutes[m] > 0)
  const total = parts.reduce((n, m) => n + b.minutes[m], 0)
  return (
    <div className="grid gap-1.5 px-1 pb-2">
      <div className="flex items-center justify-between gap-2 text-[12px] font-semibold">
        <span className="flex min-w-0 flex-wrap gap-x-2 tabular-nums">
          {parts.length ? parts.map((m) => <span key={m} style={{ color: MIX_COLOR[m] }}>{hours(b.minutes[m])} {m.toLowerCase()}</span>) : <span className="text-muted">Nothing timed yet</span>}
          {b.estimated && total > 0 && <span className="text-muted">about</span>}
        </span>
        <MealDots b={b} />
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={parts.map((m) => `${hours(b.minutes[m])} ${m.toLowerCase()}`).join(', ') || 'Nothing timed yet'}>
        {parts.map((m) => <span key={m} style={{ width: `${Math.min(100, (100 * b.minutes[m]) / DAY_SCALE)}%`, background: MIX_COLOR[m] }} />)}
      </div>
    </div>
  )
}

/** Every day as a column of hours, with its meal dots under it. Tap a column to go to that day. */
export function TripChart({ days, current, onDay }: { days: DayBalance[]; current?: number; onDay: (i: number) => void }) {
  // Capped at 14 hours, so one long-haul flying day doesn't flatten every other day. Taller days run off the top.
  const max = 14 * 60
  return (
    <div className="grid gap-1">
      <div className="flex items-end gap-[3px]" style={{ height: 64 }} role="list" aria-label="Hours each day">
        {days.map((b, i) => {
          const total = ENUMS.mix.reduce((n, m) => n + b.minutes[m], 0)
          return (
            <button key={b.day} role="listitem" onClick={() => onDay(i)} aria-current={i === current ? 'true' : undefined} aria-label={`Day ${b.day}: ${ENUMS.mix.filter((m) => b.minutes[m]).map((m) => `${hours(b.minutes[m])} ${m.toLowerCase()}`).join(', ') || 'nothing timed'}`} className="press relative flex h-full min-w-0 flex-1 flex-col justify-end overflow-hidden rounded-[3px]">
              {total > 0 ? [...ENUMS.mix].reverse().filter((m) => b.minutes[m]).map((m) => <span key={m} className="block w-full shrink-0 first:rounded-t-[3px]" style={{ height: `${(100 * b.minutes[m]) / max}%`, background: MIX_COLOR[m] }} />) : <span className="block h-[2px] w-full bg-line" />}
              {total > max && <span className="absolute inset-x-0 top-0 h-1.5 bg-[repeating-linear-gradient(135deg,var(--paper)_0_3px,transparent_3px_6px)]" aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <div className="flex gap-[3px]">
        {days.map((b, i) => (
          <span key={b.day} className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 text-[10px] font-bold tabular-nums ${i === current ? 'text-ink' : 'text-muted'}`}>
            <span className={i === current ? 'rounded-full bg-sun px-1 text-on-teal' : ''}>{b.day}</span>
            <MealDots b={b} size={6} />
          </span>
        ))}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-muted">
        {ENUMS.mix.map((m) => <span key={m} className="inline-flex items-center gap-1"><span className="size-2 rounded-[2px]" style={{ background: MIX_COLOR[m] }} />{m}</span>)}
        <span className="inline-flex items-center gap-1"><Dot state="planned" size={7} />Meal</span>
      </p>
    </div>
  )
}

/** One day's hours as a small column, sitting right above that day's button in the strip. */
export function DayColumn({ b }: { b: DayBalance }) {
  const max = 14 * 60
  const total = ENUMS.mix.reduce((n, m) => n + b.minutes[m], 0)
  return (
    <span className="relative flex h-8 w-7 flex-col justify-end overflow-hidden rounded-[3px]" aria-hidden="true">
      {total > 0 ? [...ENUMS.mix].reverse().filter((m) => b.minutes[m]).map((m) => <span key={m} className="block w-full shrink-0 first:rounded-t-[3px]" style={{ height: `${(100 * b.minutes[m]) / max}%`, background: MIX_COLOR[m] }} />) : <span className="block h-[2px] w-full bg-line" />}
      {total > max && <span className="absolute inset-x-0 top-0 h-1.5 bg-[repeating-linear-gradient(135deg,var(--paper)_0_3px,transparent_3px_6px)]" />}
    </span>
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
