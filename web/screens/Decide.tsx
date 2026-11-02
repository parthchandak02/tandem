// The stops still to settle: each option side by side, a vote from each of you, then one tap to make
// the agreed stay the plan.
import { stayCost } from '../../shared/budget'
import { stayChoices, type StayChoice, type StayState } from '../../shared/decide'
import { dayLabel } from '../../shared/time'
import { toHome, type Stay, type Trip } from '../../shared/trip'
import { Icon } from '../components/Icon'
import { ToDo, type TodayActions } from './Today'

export interface DecideActions extends Pick<TodayActions, 'onBooked' | 'onChecklist'> {
  onVote: (stay: Stay) => void
  onChoose: (stay: Stay) => void
  onShow: (placeId: string) => void
}

const STATE: Record<StayState, string> = {
  booked: 'Booked',
  agreed: 'You agree',
  adopt: 'You agree on a change',
  split: 'You picked different stays',
  waiting: 'Waiting for the other vote',
  yours: 'Needs your vote',
}

function Option({ trip, stay, who, actions }: { trip: Trip; stay: Stay; who: string; actions: DecideActions }) {
  const total = stayCost(stay)
  const mine = stay.votes.includes(who)
  return (
    <article className={`shadow-card flex flex-col rounded-card bg-card p-4 ${stay.pick === 'Pick' ? 'ring-2 ring-teal' : ''}`} aria-label={stay.place}>
      {stay.pick === 'Pick' && <p className="font-hand text-teal">In the plan</p>}
      <h3 className="text-lg leading-snug font-extrabold">{stay.place}</h3>
      <p className="mt-0.5 text-sm font-semibold text-muted">{[stay.type, stay.rating].filter(Boolean).join(', ')}</p>
      <p className="mt-2 text-[15px] font-bold">
        {total.toLocaleString()} {stay.currency}
        <span className="font-medium text-muted"> total, about {trip.homeCurrency} {Math.round(toHome(trip, total, stay.currency)).toLocaleString()}</span>
      </p>
      {stay.why && <p className="mt-2 text-[15px] leading-snug">{stay.why}</p>}
      {stay.tip && <p className="mt-1 text-sm leading-snug text-muted">{stay.tip}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        <button onClick={() => actions.onVote(stay)} aria-pressed={mine} className={`press flex min-h-11 items-center gap-1.5 rounded-xl px-4 font-bold ${mine ? 'bg-teal text-on-teal' : 'border-2 border-line'}`}>
          {mine && <Icon name="check" size={18} />}{mine ? 'Your vote' : 'Vote'}
        </button>
        {stay.placeId && <button onClick={() => actions.onShow(stay.placeId)} aria-label={`Show ${stay.place} on the map`} className="press flex size-11 items-center justify-center rounded-xl border-2 border-line"><Icon name="pin" size={18} /></button>}
        {stay.link && <a href={stay.link} target="_blank" rel="noreferrer" aria-label={`Open ${stay.place}`} className="press flex size-11 items-center justify-center rounded-xl border-2 border-line"><Icon name="link" size={18} /></a>}
        <p className="ml-auto text-sm font-semibold text-muted">{stay.votes.join(' and ')}</p>
      </div>
    </article>
  )
}

function Stop({ trip, choice, who, actions }: { trip: Trip; choice: StayChoice; who: string; actions: DecideActions }) {
  const shown = choice.state === 'booked' && choice.plan ? [choice.plan] : choice.options
  return (
    <section aria-label={choice.base}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h2 className="text-2xl font-extrabold tracking-tight">{choice.base}</h2>
        <p className="text-sm font-semibold text-muted">{dayLabel(choice.checkIn)}, {choice.nights} night{choice.nights === 1 ? '' : 's'}</p>
      </div>
      <p className={`mb-2 px-1 text-sm font-bold ${choice.state === 'yours' ? 'text-hot' : 'text-teal'}`}>{STATE[choice.state]}</p>
      {choice.state === 'adopt' && choice.agreed && (
        <button onClick={() => actions.onChoose(choice.agreed!)} className="press mb-3 min-h-12 w-full rounded-2xl bg-hot px-4 font-bold text-white">Make {choice.agreed.place} the plan</button>
      )}
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {shown.map((s) => <Option key={s.id} trip={trip} stay={s} who={who} actions={actions} />)}
      </div>
    </section>
  )
}

export function Decide({ trip, who, now, actions }: { trip: Trip; who: string; now: number; actions: DecideActions }) {
  const choices = stayChoices(trip, who)
  const open = choices.filter((c) => c.state === 'yours').length
  return (
    <main className="pt-safe scroller h-full">
      <div className="mx-auto max-w-7xl px-4 pb-28 md:px-6 md:pb-8">
        <header className="pt-4 pb-5">
          <h1 className="text-[44px] leading-none font-extrabold tracking-tight">Decide</h1>
          <p className="font-hand mt-2 text-teal">{open ? `${open} stop${open === 1 ? '' : 's'} need your vote` : 'All your votes are in'}</p>
        </header>
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 gap-8">
            {choices.map((c) => <Stop key={c.base} trip={trip} choice={c} who={who} actions={actions} />)}
          </div>
          <aside className="grid gap-4 lg:sticky lg:top-4"><ToDo trip={trip} now={now} actions={actions} /></aside>
        </div>
      </div>
    </main>
  )
}
