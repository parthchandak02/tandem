// One option to choose: a stay or a booking, as a photo card. Photos swipe sideways; the icon says
// what kind of thing it is, the small logo where it gets booked. Facts are chips, pros and cons are
// short lines, and the reviews are one sentence, so two options can be compared at a glance.
import { api, VIEW } from '../lib/view'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Research } from '../../shared/trip'
import { Icon } from './Icon'
import { Info } from './Info'

export const KIND_ICON: Record<string, string> = {
  Hotel: 'hotel', Motel: 'motel', Lodge: 'lodge', 'B&B': 'bnb', Apartment: 'apartment', 'Holiday home': 'house', Resort: 'resort',
  Cruise: 'cruise', Glamping: 'tent', Campervan: 'van', Hut: 'hut', Hostel: 'hostel',
  Flight: 'plane', Stay: 'stays', Car: 'car', Boat: 'whale', Adventure: 'adventure', Tour: 'tour', 'Hot pools': 'pools',
  Dining: 'meal', Ticket: 'ticket', Bike: 'bike', Visa: 'passport', Insurance: 'shield', Other: 'flag',
}

export const AMENITY_ICON: Record<string, string> = {
  Breakfast: 'cup', Kitchen: 'kitchen', Parking: 'parking', 'Hot tub': 'tub', Spa: 'spa', View: 'view', Laundry: 'laundry',
  Wifi: 'wifi', Pool: 'pool', Restaurant: 'meal', Fireplace: 'fire', 'EV charging': 'bolt',
}

/** The site an option is booked on, by name, for the logo's label. */
const SITES: [RegExp, string][] = [[/booking\.com$/, 'Booking.com'], [/expedia\./, 'Expedia'], [/airbnb\./, 'Airbnb'], [/tripadvisor\./, 'Tripadvisor'], [/agoda\./, 'Agoda'], [/hotels\.com$/, 'Hotels.com'], [/vrbo\./, 'Vrbo'], [/google\./, 'Google']]
export function siteOf(link: string): { host: string; name: string } | null {
  try {
    const host = new URL(link).hostname.replace(/^(www|m)\./, '')
    return { host, name: SITES.find(([re]) => re.test(host))?.[1] ?? host }
  } catch {
    return null
  }
}

function Gallery({ tripId, rowId, kind, research, name }: { tripId: string; rowId: string; kind: string; research: Research; name: string }) {
  const [google, setGoogle] = useState<{ src: string; credit: string }[] | null>(null)
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const saved = research.photos.map((src) => ({ src, credit: research.photoCredit }))
  // Only asks Google when nothing is saved, and only once the card is on screen.
  useEffect(() => {
    if (saved.length || google || !box.current) return
    // Live Google photos cost a paid lookup each time, so the view-only copy shows saved ones only.
    if (VIEW) return setGoogle([])
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      seen.disconnect()
      fetch(`/api/trips/${tripId}/google-photos/${rowId}`).then((r) => (r.ok ? r.json() : { photos: [] })).then((b: { photos: { src: string; credit: string }[] }) => setGoogle(b.photos)).catch(() => setGoogle([]))
    })
    seen.observe(box.current)
    return () => seen.disconnect()
  }, [saved.length, google, tripId, rowId])
  const photos = saved.length ? saved : (google ?? [])
  const go = (i: number) => {
    const el = box.current?.querySelector('[data-strip]') as HTMLElement | null
    el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
  }
  return (
    <div ref={box} className={`relative w-full overflow-hidden bg-gradient-to-br from-photo-a to-photo-b ${photos.length || google === null && !saved.length ? 'aspect-[16/9]' : 'h-14'}`}>
      {photos.length > 0 ? (
        <div data-strip onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))} className="flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" aria-label={`Photos of ${name}`}>
          {photos.map((p, i) => <img key={p.src} src={p.src} alt={i === 0 ? name : ''} loading="lazy" decoding="async" className="size-full shrink-0 snap-center object-cover" />)}
        </div>
      ) : (
        <div className="flex size-full items-center justify-end pr-4 text-white/70"><Icon name={KIND_ICON[kind] ?? 'flag'} size={photos.length || google === null ? 44 : 26} /></div>
      )}
      {photos.length > 1 && (
        <>
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {photos.map((p, i) => <span key={p.src} className={`size-1.5 rounded-full ${i === at ? 'bg-white' : 'bg-white/50'}`} />)}
          </div>
          {at > 0 && <button onClick={() => go(at - 1)} aria-label="Previous photo" className="press absolute top-1/2 left-2 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white md:flex"><span className="rotate-90"><Icon name="chevron" size={18} /></span></button>}
          {at < photos.length - 1 && <button onClick={() => go(at + 1)} aria-label="Next photo" className="press absolute top-1/2 right-2 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white md:flex"><span className="-rotate-90"><Icon name="chevron" size={18} /></span></button>}
        </>
      )}
      {photos[at]?.credit && <span className="absolute right-2 bottom-1.5 max-w-[60%] truncate text-[10px] font-medium text-white/80 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{photos[at].credit}</span>}
    </div>
  )
}

/** A small fact. Tone says whether it helps or is a warning. */
export function Chip({ icon, children, tone = 'plain', label }: { icon?: string; children: ReactNode; tone?: 'plain' | 'good' | 'warn'; label?: string }) {
  const tones = { plain: 'bg-paper text-ink', good: 'bg-ok/15 text-ok', warn: 'bg-hot/12 text-hot' }
  return (
    <span aria-label={label} className={`inline-flex h-6.5 items-center gap-1 rounded-full px-2 text-[12px] font-semibold whitespace-nowrap ${tones[tone]}`}>
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  )
}

export function OptionCard({ tripId, rowId, name, kind, link, research, why, rating, status, chips, amenities = [], tip, actions, children, pick = false, full = false }: {
  tripId: string
  rowId: string
  name: string
  kind: string
  link: string
  research: Research
  why: string
  rating: string
  /** Booked, Not booked yet, and similar, shown above the name. */
  status?: ReactNode
  chips?: ReactNode
  amenities?: string[]
  tip?: string
  actions: ReactNode
  children?: ReactNode
  pick?: boolean
  /** Fill the width, for a card opened inside a list row instead of a sideways row. */
  full?: boolean
}) {
  const site = siteOf(link)
  const [logo, setLogo] = useState(true)
  return (
    <article data-row={rowId} aria-label={name} className={`flex flex-col overflow-hidden rounded-card bg-card ${full ? 'w-full border-2 border-line' : 'shadow-card w-[80vw] max-w-[20rem] shrink-0 snap-start sm:w-[20rem] md:w-auto md:max-w-none md:shrink'} ${pick ? 'ring-2 ring-sun' : ''}`}>
      <div className="relative">
        <Gallery tripId={tripId} rowId={rowId} kind={kind} research={research} name={name} />
        <span className="absolute top-2 left-2 inline-flex h-7 items-center gap-1 rounded-full bg-card/90 px-2.5 text-[12px] font-bold text-ink backdrop-blur">
          <Icon name={KIND_ICON[kind] ?? 'flag'} size={15} />{kind || 'Option'}
        </span>
        {pick && <span className="absolute top-2 right-2 inline-flex h-7 items-center gap-1 rounded-full bg-sun px-2.5 text-[12px] font-bold text-on-teal"><Icon name="star" size={13} />Pick</span>}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        {status}
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[17px] leading-snug font-extrabold">{name}</h3>
          {site && logo && (
            <a href={link} target="_blank" rel="noreferrer" title={`Open on ${site.name}`} aria-label={`Open on ${site.name}`} className="press mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-lg border-2 border-line bg-white">
              <img src={api(`/api/logo/${site.host}`)} alt="" width={18} height={18} onError={() => setLogo(false)} />
            </a>
          )}
        </div>
        {(chips || rating) && (
          <div className="flex flex-wrap gap-1.5">
            {chips}
            {rating && <Chip icon="star" label={`Rated ${rating}${research.reviewCount ? ` from ${research.reviewCount} reviews` : ''}`}>{rating}{research.reviewCount ? <span className="font-medium text-muted">· {research.reviewCount.toLocaleString()}</span> : null}</Chip>}
          </div>
        )}
        {amenities.length > 0 && (
          <p className="flex flex-wrap gap-2 text-muted" aria-label={`Has ${amenities.join(', ')}`}>
            {amenities.map((a) => <span key={a} title={a}><Icon name={AMENITY_ICON[a] ?? 'check'} size={17} /></span>)}
          </p>
        )}
        {why && <p className="text-[14px] leading-snug font-medium">{pick && <span className="mr-1 font-bold text-sun">Why:</span>}{why}</p>}
        {(research.pros.length > 0 || research.cons.length > 0) && (
          <ul className="grid gap-0.5 text-[13.5px] leading-snug">
            {research.pros.map((p) => <li key={`p${p}`} className="flex gap-2"><span className="mt-[3px] text-ok"><Icon name="plusc" size={14} /></span><span className="sr-only">Pro: </span>{p}</li>)}
            {research.cons.map((c) => <li key={`c${c}`} className="flex gap-2"><span className="mt-[3px] text-hot"><Icon name="minus" size={14} /></span><span className="sr-only">Con: </span>{c}</li>)}
          </ul>
        )}
        {research.reviews && <p className="line-clamp-3 flex gap-2 text-[12.5px] leading-snug text-muted"><span className="mt-0.5 shrink-0"><Icon name="quote" size={14} /></span>{research.reviews}</p>}
        {tip && <p className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold text-muted">Notes<Info label={`Notes on ${name}`}>{tip}</Info></p>}
        {children}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1.5">{actions}</div>
      </div>
    </article>
  )
}

/** A row of options that scrolls sideways, with a title above. */
export function OptionRow({ title, note, children, label }: { title: ReactNode; note?: ReactNode; children: ReactNode; label: string }) {
  return (
    <section aria-label={label}>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
        {note && <p className="text-sm font-semibold text-muted">{note}</p>}
      </div>
      <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 items-stretch gap-3 overflow-x-auto px-4 pt-0.5 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-3">{children}</div>
    </section>
  )
}
