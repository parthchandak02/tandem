// Everything to show at a counter, kept on the phone so it works with no signal.
import { useState } from 'react'
import type { Trip } from '../../shared/trip'
import { passes, type Pass } from '../../shared/wallet'
import { Icon } from '../components/Icon'

function Code({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={() => {
        void navigator.clipboard?.writeText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      aria-label={`Copy confirmation ${value}`}
      className="press mt-2 flex min-h-11 items-center gap-2"
    >
      <span className="font-mono text-2xl font-medium select-text">{value}</span>
      <span className="text-sm font-bold text-teal">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function Ticket({ pass, onConfirm }: { pass: Pass; onConfirm: (p: Pass, code: string) => void }) {
  return (
    <article aria-label={pass.title} className={`ticket rounded-card bg-card px-5 py-4 ${pass.booked ? '' : 'opacity-75'}`}>
      <p className="flex justify-between gap-3 text-sm font-bold text-muted"><span>{pass.kind}</span><span>{pass.booked ? 'Booked' : 'Not booked yet'}</span></p>
      <h2 className="mt-1 text-xl leading-tight font-extrabold tracking-tight">{pass.title}</h2>
      <p className="mt-0.5 text-[15px] font-medium text-muted">{[pass.whenLabel, pass.detail].filter(Boolean).join(', ')}</p>
      {pass.confirmation ? <Code value={pass.confirmation} /> : (
        <input
          aria-label={`Confirmation for ${pass.title}`}
          placeholder="Add confirmation"
          autoComplete="off"
          onBlur={(e) => e.target.value.trim() && onConfirm(pass, e.target.value.trim())}
          className="mt-2 min-h-11 w-full rounded-xl border-2 border-dashed border-line bg-transparent px-3 font-medium text-ink"
        />
      )}
      {pass.link && <a href={pass.link} target="_blank" rel="noreferrer" className="press mt-2 flex min-h-9 items-center gap-1.5 text-sm font-bold text-teal"><Icon name="link" size={18} />Open booking</a>}
    </article>
  )
}

export function Wallet({ trip, onConfirm }: { trip: Trip; onConfirm: (p: Pass, code: string) => void }) {
  const all = passes(trip)
  const booked = all.filter((p) => p.booked).length
  return (
    <main className="pt-safe scroller h-full">
      <div className="mx-auto max-w-5xl px-4 pb-28 md:px-6 md:pb-8">
        <header className="pt-4 pb-5">
          <h1 className="text-[44px] leading-none font-extrabold tracking-tight">Wallet</h1>
          <p className="font-hand mt-2 text-teal">{booked} of {all.length} booked, all saved for no signal</p>
        </header>
        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {all.map((p) => <Ticket key={p.id} pass={p} onConfirm={onConfirm} />)}
        </div>
      </div>
    </main>
  )
}
