// A panel that rises from the bottom on a phone and floats in the middle on a wide screen.
import { useEffect, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Sheet({ title, sub, label, onClose, children, wide = false, footer }: { title: string; /** A quiet line over the title. */ sub?: ReactNode; /** The name read out, when it should say more than the title. */ label?: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:items-center md:justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={label ?? title} onClick={(e) => e.stopPropagation()} className={`sheet pb-safe flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-sheet bg-paper md:max-h-[calc(100dvh-48px)] md:rounded-sheet ${wide ? 'md:max-w-3xl' : 'md:max-w-xl'}`}>
        <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2 md:px-5">
          <div className="min-w-0">
            {sub && <p className="truncate text-[13px] font-semibold text-muted">{sub}</p>}
            <h2 className={`text-xl font-extrabold tracking-tight ${sub ? 'leading-tight' : 'truncate'}`}>{title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 self-start shrink-0 items-center justify-center"><Icon name="close" size={20} /></button>
        </header>
        <div className="scroller min-h-0 flex-1 px-4 pb-4 md:px-5">{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-4 py-2.5 md:px-5">{footer}</div>}
      </div>
    </div>
  )
}
