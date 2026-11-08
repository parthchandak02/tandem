import type { ReactNode } from 'react'
import { whenLabel } from '../../shared/time'
import type { Item } from '../../shared/trip'
import { Chip } from './Chip'

const QUIET = new Set(['No booking', ''])

export function Tick({ done, label, onTick }: { done: boolean; label: string; onTick: () => void }) {
  return (
    <button onClick={onTick} aria-label={done ? `Mark not done: ${label}` : `Mark done: ${label}`} aria-pressed={done} className="press relative flex w-12 shrink-0 items-center justify-center">
      <span className="block size-[26px] rounded-full border-[2.5px] border-teal" />
      {done && (
        <span className="stamp absolute top-1/2 left-0.5 -mt-2.5 rounded-md border-[2.5px] border-hot bg-card px-1 text-[11px] leading-4 font-extrabold text-hot">
          DONE
        </span>
      )}
    </button>
  )
}

export function ItemRow({ item, zone, onOpen, onTick, showStatus, handle }: { item: Item; zone?: string; onOpen: () => void; onTick: () => void; showStatus?: boolean; handle?: ReactNode }) {
  const alternative = item.kind === 'Alternative'
  return (
    <li className="drag-row flex items-stretch border-b-2 border-dashed border-line last:border-b-0">
      <Tick done={item.done} label={item.plan} onTick={onTick} />
      <button onClick={onOpen} className="press min-h-16 min-w-0 flex-1 py-3 pr-3 text-left">
        <span className="block text-[13px] font-semibold text-muted">
          {alternative ? 'Alternative' : whenLabel(item, zone)}
        </span>
        <span className={`block text-base leading-snug font-semibold ${item.done || alternative ? 'text-muted' : ''}`}>{item.plan}</span>
        {showStatus && !QUIET.has(item.status) && (
          <span className="mt-1.5 block">
            <Chip label={item.status} />
          </span>
        )}
      </button>
      {handle}
    </li>
  )
}
