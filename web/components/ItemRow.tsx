import { whenLabel } from '../../shared/time'
import type { Item } from '../../shared/trip'

export function ItemRow({ item, onOpen, onTick }: { item: Item; onOpen: () => void; onTick: () => void }) {
  return (
    <li className="flex items-stretch border-b border-line last:border-b-0">
      <button
        onClick={onTick}
        aria-label={item.done ? `Mark not done: ${item.plan}` : `Mark done: ${item.plan}`}
        aria-pressed={item.done}
        className="flex w-12 shrink-0 items-center justify-center"
      >
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 text-sm ${
            item.done ? 'border-accent bg-accent text-on-accent' : 'border-muted'
          }`}
        >
          {item.done ? '✓' : ''}
        </span>
      </button>
      <button onClick={onOpen} className="min-h-14 flex-1 py-3 pr-3 text-left">
        <span className="block text-xs text-muted">{whenLabel(item)}</span>
        <span className={`block text-[15px] leading-snug ${item.done ? 'text-muted line-through' : ''}`}>{item.plan}</span>
      </button>
    </li>
  )
}
