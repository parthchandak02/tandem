// The packing list: one bag at a time, grouped like a suitcase. Each row is slim (tick, how many,
// what, why) and opens to change it. Ticks are saved to the trip, so both phones agree.
import { useEffect, useState } from 'react'
import type { ChecklistItem, Trip } from '../../shared/trip'
import { countOf, ownerOf, packGroups, packItems, SHARED } from '../../shared/packing'
import { packingList, typeOf, type WearType } from '../../shared/wear'
import { tempsIn } from '../../shared/weather'
import { usePeople } from '../lib/people'
import { useTripWeather } from '../lib/weather'
import { lastReveal, REVEAL_EVENT } from '../lib/reveal'
import { Choice } from './Choice'
import { ClothesIcon, Icon } from './Icon'
import { Info } from './Info'
import { PackTick } from './ItemRow'
import { Progress } from './Progress'

export interface PackActions {
  onPack: (c: ChecklistItem) => void
  onCount: (c: ChecklistItem, count: number) => void
  onToBuy: (c: ChecklistItem) => void
  onRemove: (c: ChecklistItem) => void
  /** Puts things on one person's list, or the shared one. */
  onAdd: (tasks: string[], who: string) => void
}

const GROUP_CLOTHES: Record<string, WearType> = {
  Everyday: 'tee', 'Warm days': 'shorts', 'Cold and mountain': 'puffer', Water: 'swimsuit', 'Travel and dinners': 'collared',
  'Sleep and underwear': 'pyjamas', Accessories: 'cap', Shoes: 'sneakers',
}

const small = 'press flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-line px-3 text-sm font-bold'

function PackRow({ item, icon, open, onToggle, actions }: { item: ChecklistItem; icon: WearType | null; open: boolean; onToggle: () => void; actions: PackActions }) {
  const { unit } = useTripWeather()
  return (
    <li data-row={item.id} className="border-b-2 border-dashed border-line last:border-b-0">
      <div className="flex min-h-12 items-stretch">
        <PackTick packed={item.done} label={item.task} onTick={() => actions.onPack(item)} />
        <button type="button" data-open onClick={onToggle} aria-expanded={open} className="press flex min-w-0 flex-1 items-center gap-2 py-2 pr-3 text-left">
          {icon && <span className="shrink-0 text-muted"><ClothesIcon type={icon} size={20} /></span>}
          <span className="min-w-0 flex-1">
            <span className={`block text-[15px] leading-snug font-semibold ${item.done ? 'text-muted line-through decoration-2' : ''}`}>
              {item.count > 1 && <span className="mr-1.5 font-extrabold tabular-nums">{item.count} ×</span>}{item.task}
            </span>
            {item.notes && <span className="block text-[13px] leading-snug font-medium text-muted">{tempsIn(item.notes, unit)}</span>}
          </span>
          {item.toBuy && !item.done && <span className="inline-flex h-6 shrink-0 items-center rounded-full border-2 border-hot px-2.5 text-[12px] font-bold text-hot">To buy</span>}
          <span className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={16} /></span>
        </button>
      </div>
      {open && (
        <div data-edit className="enter flex flex-wrap items-center gap-2 pb-3 pl-12">
          <span className="flex items-center rounded-xl border-2 border-line" role="group" aria-label={`How many: ${item.task}`}>
            <button type="button" disabled={item.count < 2} onClick={() => actions.onCount(item, item.count - 1)} aria-label="One fewer" className="press flex size-11 items-center justify-center disabled:opacity-30"><Icon name="minus" size={18} /></button>
            <span className="min-w-6 text-center text-[15px] font-bold tabular-nums">{item.count}</span>
            <button type="button" onClick={() => actions.onCount(item, item.count + 1)} aria-label="One more" className="press flex size-11 items-center justify-center"><Icon name="plus" size={18} /></button>
          </span>
          <button type="button" onClick={() => actions.onToBuy(item)} className={small}>{item.toBuy ? <><Icon name="check" size={16} />Got it</> : 'Need to buy'}</button>
          {item.link && <a href={item.link} target="_blank" rel="noreferrer" className={small}><Icon name="link" size={16} />Shop</a>}
          <button type="button" onClick={() => actions.onRemove(item)} aria-label={`Delete ${item.task}`} className={`${small} w-11 px-0 text-muted`}><Icon name="close" size={16} /></button>
        </div>
      )}
    </li>
  )
}

function AddRow({ who, onAdd }: { who: string; onAdd: (task: string) => void }) {
  const [text, setText] = useState('')
  return (
    <form data-edit onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAdd(text.trim()); setText('') }} className="flex gap-2">
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={who === SHARED ? 'Add something shared' : `Add for ${who}`} aria-label={who === SHARED ? 'Add something shared' : `Add for ${who}`} autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-dashed border-muted bg-card px-3 font-medium text-ink placeholder:text-muted" />
      {text.trim() && <button className="press min-h-11 rounded-xl bg-teal px-4 font-bold text-on-teal">Add</button>}
    </form>
  )
}

/** days: what each traveller wears each day, which can start a list that is still empty. */
export function Packing({ trip, who, days, actions }: { trip: Trip; who: string; days: { who: string; pieces: string[] }[][]; actions: PackActions }) {
  const [bag, setBag] = useState(trip.travellers.includes(who) ? who : trip.travellers[0] ?? SHARED)
  const [open, setOpen] = useState('')
  const [buying, setBuying] = useState(false)
  const all = packItems(trip)
  // Search jumps to a row, which may be in another bag or hidden by the filter.
  useEffect(() => {
    const show = (id: string) => {
      const hit = all.find((c) => c.id === id)
      if (!hit) return
      setBag(ownerOf(trip, hit))
      setBuying(false)
    }
    const ask = (e: Event) => show((e as CustomEvent<string>).detail)
    addEventListener(REVEAL_EVENT, ask)
    if (lastReveal.id && Date.now() - lastReveal.at < 3000) show(lastReveal.id)
    return () => removeEventListener(REVEAL_EVENT, ask)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const mine = all.filter((c) => ownerOf(trip, c) === bag)
  // Everything is counted in things, so five tees are five here and in each group.
  const total = countOf(mine)
  const packed = countOf(mine.filter((c) => c.done))
  const toBuy = mine.filter((c) => c.toBuy && !c.done)
  const shopping = buying && toBuy.length > 0
  const [people] = usePeople()
  const cut = people.find((p) => p.name === bag)?.wear.cut
  const groups = packGroups(trip, shopping ? toBuy : mine)
  const fromDays = bag === SHARED ? [] : packingList(days.map((d) => ({ pieces: d.find((r) => r.who === bag)?.pieces ?? [] }))).map((p) => p.piece)
  return (
    <section aria-label="Packing list" className="grid gap-3">
      <h2 className="font-hand hidden items-center gap-1 px-1 text-teal md:flex">Packing list</h2>
      <Choice label="Whose bag" hideLabel value={bag} onChange={(b) => { setBag(b); setOpen(''); setBuying(false) }} options={[...trip.travellers, SHARED].map((t) => ({ value: t, label: t }))} />
      {mine.length > 0 && (
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1"><Progress done={packed} total={total} label={packed === total ? 'All packed' : `${packed} of ${total} packed`} /></div>
          {toBuy.length > 0 && (
            <button type="button" onClick={() => setBuying(!buying)} aria-pressed={shopping} className={`press min-h-11 shrink-0 rounded-full border-2 border-hot px-3.5 text-sm font-bold ${shopping ? 'bg-hot text-white' : 'text-hot'}`}>To buy <span className="tabular-nums">{countOf(toBuy)}</span></button>
          )}
          <Info label="About the packing list">Ticks are shared, so both phones show what is packed. Tap a row to change how many, or to mark what still has to be bought.</Info>
        </div>
      )}
      {mine.length === 0 && (
        <div className="shadow-card grid gap-3 rounded-card bg-card p-4">
          <p className="font-medium text-muted">{bag === SHARED ? 'Nothing shared yet.' : `Nothing on ${bag}'s list yet.`}</p>
          {fromDays.length > 0 && <button data-edit type="button" onClick={() => actions.onAdd(fromDays, bag)} className="press min-h-11 rounded-xl bg-teal px-4 font-bold text-on-teal">Fill from the days</button>}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h3 className="mb-1 flex items-center gap-1.5 px-1 text-[15px] font-bold">
            <span className="text-teal">{GROUP_CLOTHES[g.label] ? <ClothesIcon type={GROUP_CLOTHES[g.label]} size={19} /> : <Icon name={g.label === 'Toiletries' ? 'spa' : 'bag'} size={17} />}</span>{g.label}<span className="font-semibold text-muted tabular-nums">{g.total}</span>
          </h3>
          <ul className="shadow-card rounded-card bg-card">
            {g.items.map((c) => <PackRow key={c.id} item={c} icon={GROUP_CLOTHES[g.label] ? typeOf(c.task, cut) ?? GROUP_CLOTHES[g.label] : null} open={open === c.id} onToggle={() => setOpen(open === c.id ? '' : c.id)} actions={actions} />)}
          </ul>
        </section>
      ))}
      <AddRow who={bag} onAdd={(task) => actions.onAdd([task], bag)} />
    </section>
  )
}
