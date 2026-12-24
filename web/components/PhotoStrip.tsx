// Photos of one thing, side by side: swipe on a phone, arrows on a wide screen, a dot for each.
// Options (stays, bookings) and a day's places all use it, so photos behave the same everywhere.
import { useRef, useState } from 'react'
import type { Photo } from '../../shared/placePhotos'
import { Icon } from './Icon'

const arrow = 'press absolute top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white md:flex'

export function PhotoStrip({ photos, name }: { photos: Photo[]; name: string }) {
  const [at, setAt] = useState(0)
  const strip = useRef<HTMLDivElement>(null)
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' })
  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-photo-a to-photo-b">
      <div ref={strip} data-strip role="group" aria-label={`Photos of ${name}`} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))} className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
        {photos.map((p, i) => <img key={p.src} src={p.src} alt={photos.length > 1 ? `${name}, photo ${i + 1} of ${photos.length}` : name} loading="lazy" decoding="async" className="size-full shrink-0 snap-center object-cover" />)}
      </div>
      {photos.length > 1 && (
        <>
          <div aria-hidden className="pointer-events-none absolute top-2.5 right-2.5 flex gap-1.5 rounded-full bg-black/40 px-2 py-1.5">
            {photos.map((p, i) => <span key={p.src} className={`size-1.5 rounded-full ${i === at ? 'bg-white' : 'bg-white/50'}`} />)}
          </div>
          {at > 0 && <button onClick={() => go(at - 1)} aria-label="Previous photo" className={`${arrow} left-2`}><span className="rotate-90"><Icon name="chevron" size={18} /></span></button>}
          {at < photos.length - 1 && <button onClick={() => go(at + 1)} aria-label="Next photo" className={`${arrow} right-2`}><span className="-rotate-90"><Icon name="chevron" size={18} /></span></button>}
        </>
      )}
      {photos[at]?.credit && <span className="absolute right-2 bottom-1.5 max-w-[80%] truncate text-[10px] font-medium text-white/85 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{photos[at].credit}</span>}
    </div>
  )
}
