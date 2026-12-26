// Your lists: things to do and ideas, the packing list, and what to wear each day.
import { dueLabel } from '../../shared/checklist'
import { PACKING, packItems } from '../../shared/packing'
import { dayLabel, localDate } from '../../shared/time'
import type { ChecklistItem, DeletedRow, Trip, Wish } from '../../shared/trip'
import { validate, type Problem } from '../../shared/validate'
import { Choice, dayOptions } from '../components/Choice'
import { Clothes, useClothes } from '../components/Clothes'
import { Icon } from '../components/Icon'
import { Tick } from '../components/ItemRow'
import { Packing, type PackActions } from '../components/Packing'
import { Progress } from '../components/Progress'
import { Page, Parts, ui } from '../components/ui'
import type { ListPart } from '../lib/routes'

export interface ListActions {
  onChecklist: (c: ChecklistItem) => void
  onIdeaToDay: (wish: Wish, day: number) => void
  onDeleteCheck: (c: ChecklistItem) => void
  onRestore: (row: DeletedRow) => void
  onProblem: (problem: Problem) => void
  onWear: (day: number) => void
  pack: PackActions
}

function Checklist({ trip, actions }: { trip: Trip; actions: ListActions }) {
  const tasks = trip.checklist.filter((c) => c.category !== PACKING)
  const categories = [...new Set(tasks.map((c) => c.category))]
  const left = tasks.filter((c) => !c.done).length
  return (
    <>
      <Progress done={tasks.length - left} total={tasks.length} label={!tasks.length ? 'Nothing to do yet' : left ? `${tasks.length - left} of ${tasks.length} done` : 'All done'} />
      <div className={ui.columns}>
        {categories.map((category) => (
          <section key={category} aria-label={category} className="grid gap-1.5">
            <h2 className={ui.label}>{category}</h2>
            <ul className={ui.card}>
              {tasks.filter((c) => c.category === category).map((c) => {
                const due = dueLabel(c.due)
                return (
                  <li key={c.id} data-row={c.id} className={`flex items-stretch ${ui.row}`}>
                    <Tick done={c.done} label={c.task} onTick={() => actions.onChecklist(c)} />
                    <div className="min-h-12 min-w-0 flex-1 py-3 pr-2">
                      <p className={`text-[15px] leading-snug font-semibold ${c.done ? 'text-muted' : ''}`}>{c.task}</p>
                      {(due || c.notes) && <p className="mt-0.5 text-[13px] leading-snug font-medium text-muted">{[due && `By ${due}`, c.notes].filter(Boolean).join('. ')}</p>}
                    </div>
                    {c.link && <a href={c.link} target="_blank" rel="noreferrer" aria-label={`Open the link for ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-muted"><Icon name="link" size={18} /></a>}
                    <button data-edit onClick={() => actions.onDeleteCheck(c)} aria-label={`Delete ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-quiet"><Icon name="close" size={16} /></button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        <Ideas trip={trip} actions={actions} />
      </div>
    </>
  )
}

/** Things you'd like to do that no day has yet. Once one has a day, the Plan shows it. */
function Ideas({ trip, actions }: { trip: Trip; actions: ListActions }) {
  const ideas = trip.wishlist.filter((w) => w.inPlan !== 'In plan')
  if (!ideas.length) return null
  return (
    <section aria-label="Ideas" className="grid gap-1.5">
      <h2 className={ui.label}>Ideas, not in the plan yet</h2>
      <ul className={ui.card}>
        {ideas.map((w) => (
          <li key={w.id} data-row={w.id} className={`flex items-center gap-3 py-2 pr-2 pl-3.5 ${ui.row}`}>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] leading-snug font-semibold">{w.wish}</p>
              {w.whereWhy && <p className="mt-0.5 text-[13px] leading-snug text-muted">{w.whereWhy}</p>}
            </div>
            <div data-edit className="w-[8.5rem] shrink-0"><Choice label={`Add ${w.wish} to a day`} hideLabel value="" placeholder="Pick a day" onChange={(v) => actions.onIdeaToDay(w, Number(v))} variant="list" options={dayOptions(trip.days, dayLabel)} /></div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Checks({ problems, actions }: { problems: Problem[]; actions: ListActions }) {
  if (!problems.length) return <p className="py-8 text-center font-medium text-muted">No problems found in the plan</p>
  return (
    <ul className={`${ui.card} max-w-3xl`}>
      {problems.map((p, n) => (
        <li key={`${p.rule}-${n}`} className={ui.row}>
          <button onClick={() => actions.onProblem(p)} className="press flex min-h-12 w-full items-start gap-3 px-3.5 py-2.5 text-left">
            <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${p.level === 'error' ? 'bg-hot' : 'bg-sun'}`} />
            <span className="min-w-0"><span className="block leading-snug font-semibold">{p.message}</span><span className="block text-[13px] font-semibold text-muted">{p.level === 'error' ? 'Needs fixing' : 'Worth a look'}</span></span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Deleted({ trip, actions }: { trip: Trip; actions: ListActions }) {
  if (!trip.deleted.length) return <p className="py-8 text-center font-medium text-muted">Nothing deleted</p>
  return (
    <ul className={`${ui.card} max-w-2xl`}>
      {trip.deleted.map((d) => (
        <li key={d.id} data-row={d.id} className={`flex items-center justify-between gap-3 px-3.5 py-2 ${ui.row}`}>
          <div className="min-w-0"><p className="leading-snug font-semibold">{d.label}</p><p className="text-[13px] font-semibold text-muted">{d.from}</p></div>
          <button data-edit onClick={() => actions.onRestore(d)} className={ui.secondary}>Restore</button>
        </li>
      ))}
    </ul>
  )
}

export function Lists({ trip, who, now, part, actions }: { trip: Trip; who: string; now: number; part: ListPart; actions: ListActions }) {
  const days = useClothes(trip)
  if (part === 'Checks' || part === 'Deleted') {
    const back = <a href="#Lists" aria-label="Back to Lists" className="press -ml-3 flex size-11 shrink-0 items-center justify-center text-muted"><span className="rotate-90"><Icon name="chevron" size={22} /></span></a>
    return (
      <Page title={part === 'Checks' ? 'Plan checks' : 'Deleted'} back={back}>
        {part === 'Checks' ? <Checks problems={validate(trip, localDate(now, trip.timeZone))} actions={actions} /> : <Deleted trip={trip} actions={actions} />}
      </Page>
    )
  }
  const packing = packItems(trip)
  const parts = [
    { label: 'To do', href: '#Lists', on: part === 'Checklist', count: trip.checklist.filter((c) => !c.done && c.category !== PACKING).length },
    { label: 'Packing', href: '#Lists/Packing', on: part === 'Packing', count: packing.filter((c) => !c.done).length },
    { label: 'Clothes', href: '#Lists/Clothes', on: part === 'Clothes' },
  ]
  return (
    <Page title="Lists" parts={<Parts label="Lists" parts={parts} />}>
      {part === 'Checklist' && <Checklist trip={trip} actions={actions} />}
      {part === 'Packing' && <Packing trip={trip} who={who} days={days.map((d) => d.rows)} actions={actions.pack} />}
      {part === 'Clothes' && <Clothes trip={trip} days={days} now={now} onOpen={actions.onWear} />}
    </Page>
  )
}
