// A panel that rises from the bottom on a phone and floats in the middle on a wide screen.
import { useEffect, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Sheet({ title, onClose, children, wide = false, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:items-center md:justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className={`sheet pb-safe flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-sheet bg-paper md:max-h-[calc(100dvh-48px)] md:rounded-sheet ${wide ? 'md:max-w-3xl' : 'md:max-w-xl'}`}>
        <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-2.5 pb-1 md:px-5">
          <h2 className="min-w-0 truncate text-xl font-extrabold tracking-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 shrink-0 items-center justify-center"><Icon name="close" size={20} /></button>
        </header>
        <div className="scroller min-h-0 flex-1 px-4 pb-4 md:px-5">{children}</div>
        {footer && <div className="shrink-0 border-t border-line px-4 py-2.5 md:px-5">{footer}</div>}
      </div>
    </div>
  )
}
