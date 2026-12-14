// Everything to show at a counter, kept on the phone so it works with no signal.
import { VIEW } from '../lib/view'
import { useEffect, useState } from 'react'
import type { Booking, Trip, TripDocument } from '../../shared/trip'
import { docsFor, onDocCacheChange, savedDocFiles } from '../../shared/documents'
import { DocLinks } from '../components/Documents'
import { passes, walletSubtitle, type Pass } from '../../shared/wallet'
import { Icon } from '../components/Icon'

const EMPTY_SET: ReadonlySet<string> = new Set()

function useWalletDocCache(docs: TripDocument[], override?: ReadonlySet<string> | null): ReadonlySet<string> | null {
  const key = [...new Set(docs.map((d) => d.file).filter(Boolean))].join('\0')
  const [saved, setSaved] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    if (override !== undefined || !key) return
    let active = true
    let seq = 0
    const files = key.split('\0').map((file) => ({ file }))
    const check = () => {
      const id = ++seq
      void savedDocFiles(files).then((set) => {
        if (active && id === seq) setSaved(set)
      })
    }
    const onVisible = () => {
      if (!document.hidden) check()
    }
    check()
    const off = onDocCacheChange(check)
    window.addEventListener('hashchange', check)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      off()
      window.removeEventListener('hashchange', check)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, override])
  if (override !== undefined) return override
  return key ? saved : EMPTY_SET
}

function Code({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  // The view-only copy has the code masked, so there is nothing to copy.
  if (VIEW) return <p className="mt-1 min-h-11 font-mono text-xl font-medium text-muted">{value}</p>
  return (
    <button
      onClick={() => {
        void navigator.clipboard?.writeText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      aria-label={`Copy confirmation ${value}`}
      className="press mt-1 flex min-h-11 items-center gap-2"
    >
      <span className="font-mono text-xl font-medium select-text">{value}</span>
      <span className="text-sm font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function Ticket({ pass, docs, booking, cachedFiles, onConfirm, onDoc, onBooked }: { pass: Pass; docs: TripDocument[]; booking?: Booking; cachedFiles?: ReadonlySet<string> | null; onConfirm: (p: Pass, code: string) => void; onDoc: (d: TripDocument) => void; onBooked: (b: Booking) => void }) {
  return (
    <article aria-label={pass.title} className={`ticket rounded-card bg-card px-4 py-3 ${pass.booked ? '' : 'opacity-75'}`}>
      <p className="flex justify-between gap-3 text-sm font-bold text-muted"><span>{pass.kind}</span><span>{pass.booked ? 'Booked' : 'Not booked yet'}</span></p>
      <h2 className="mt-0.5 text-lg leading-tight font-extrabold tracking-tight">{pass.title}</h2>
      <p className="mt-0.5 text-[15px] font-medium text-muted">{[pass.whenLabel, pass.detail].filter(Boolean).join(', ')}</p>
      {pass.confirmation ? <Code value={pass.confirmation} /> : (
        <input
          data-edit
          aria-label={`Confirmation for ${pass.title}`}
          placeholder="Add confirmation"
          autoComplete="off"
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => e.target.value.trim() && onConfirm(pass, e.target.value.trim())}
          className="mt-2 min-h-11 w-full rounded-xl border-2 border-dashed border-line bg-transparent px-3 font-medium text-ink"
        />
      )}
      {docs.length > 0 && <div className="mt-2"><DocLinks docs={docs} onOpen={onDoc} cachedFiles={cachedFiles} /></div>}
      {pass.link && <a href={pass.link} target="_blank" rel="noreferrer" className="press mt-2 flex min-h-11 items-center gap-1.5 text-sm font-bold text-teal"><Icon name="link" size={18} />Open booking</a>}
      {booking?.booked && <button data-edit onClick={() => onBooked(booking)} className="press mt-1 flex min-h-11 items-center gap-1.5 text-sm font-bold text-teal"><Icon name="undo" size={18} />Undo booking</button>}
    </article>
  )
}

export function Wallet({ trip, cachedFiles, onConfirm, onDoc, onAddDoc, onBooked }: { trip: Trip; cachedFiles?: ReadonlySet<string> | null; onConfirm: (p: Pass, code: string) => void; onDoc: (d: TripDocument) => void; onAddDoc: () => void; onBooked: (b: Booking) => void }) {
  const saved = useWalletDocCache(trip.documents, cachedFiles)
  const all = passes(trip)
  const onPass = (p: Pass) => docsFor(trip, ...[p.bookingId, p.id].filter(Boolean))
  const shown = new Set(all.flatMap((p) => onPass(p).map((d) => d.id)))
  const others = trip.documents.filter((d) => !shown.has(d.id))
  const booked = all.filter((p) => p.booked).length
  return (
    <main className="pt-safe scroller h-full">
      <div className="px-(--gutter) pb-28 md:pb-6">
        <header className="pt-3 pb-3">
          <h1 className="text-[30px] leading-tight font-extrabold tracking-tight">Wallet</h1>
          <p className="font-hand mt-0.5 text-teal">{walletSubtitle(booked, all.length, trip.documents, saved, VIEW)}</p>
        </header>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {all.map((p) => <Ticket key={p.id} pass={p} docs={onPass(p)} booking={trip.bookings.find((b) => b.id === p.bookingId)} cachedFiles={saved} onConfirm={onConfirm} onDoc={onDoc} onBooked={onBooked} />)}
        </div>
        <section aria-label="Documents" className="mt-5 max-w-3xl">
          <h2 className="font-hand mb-1 flex items-center justify-between px-1 text-teal">Documents<button data-edit onClick={onAddDoc} className="press min-h-11 px-1 font-bold">Add</button></h2>
          {others.length ? <div className="shadow-card rounded-card bg-card p-3"><DocLinks docs={others} onOpen={onDoc} cachedFiles={saved} /></div> : (
            <p className="rounded-card bg-card px-4 py-3 text-sm leading-snug text-muted">{trip.documents.length ? 'Every document is on its ticket above.' : 'Insurance, visas and anything else worth having at a counter. Add a Google Drive link or upload a PDF.'}</p>
          )}
        </section>
      </div>
    </main>
  )
}
