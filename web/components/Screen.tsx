// A scrolling screen with a big hero and a compact title that fades in as the hero scrolls away.
import { useRef, useState, type ReactNode } from 'react'

export function Hero({ photo, credit, children, height = 'h-[34dvh] min-h-60 md:h-[30dvh] md:min-h-56' }: { photo?: string; credit?: string; children: ReactNode; height?: string }) {
  return (
    <header className={`relative flex ${height} flex-col justify-end overflow-hidden rounded-b-sheet bg-gradient-to-br from-photo-a to-photo-b text-white`}>
      {photo && <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/35" />
      <div className="relative px-4 pb-4 md:px-5">{children}</div>
      {credit && <p className="absolute right-3 bottom-1.5 max-w-[70%] truncate text-[9px] text-white/70">{credit}</p>}
    </header>
  )
}

export function Screen({ title, hero, children }: { title: string; hero: ReactNode; children: ReactNode }) {
  const [compact, setCompact] = useState(false)
  const heroRef = useRef<HTMLDivElement>(null)
  return (
    <div className="relative h-full">
      <div
        aria-hidden={!compact}
        className={`glass pt-safe absolute inset-x-0 top-0 z-10 border-b border-line transition-opacity duration-200 ${compact ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        <p className="h-11 truncate pr-[calc(var(--bar-w,16rem)+var(--gutter)+8px)] pl-4 text-[15px] leading-[44px] font-bold md:pl-5">{title}</p>
      </div>
      <div
        className="scroller h-full pb-28 md:pb-0"
        onScroll={(e) => setCompact(e.currentTarget.scrollTop > (heroRef.current?.offsetHeight ?? 300) - 110)}
      >
        <div ref={heroRef}>{hero}</div>
        {children}
      </div>
    </div>
  )
}
