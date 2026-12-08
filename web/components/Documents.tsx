// Documents: a list by kind, a viewer that shows Drive files and uploads inside the app, an add
// form, and small links that put a document on the card it belongs to.
import { useEffect, useState } from 'react'
import { docHref, docOfflineStatus, isImage, isPdf, onDocCacheChange, previewUrl, savedDocFiles } from '../../shared/documents'
import { ENUMS } from '../../shared/format'
import type { Trip, TripDocument } from '../../shared/trip'
import { Icon } from './Icon'
import { VIEW } from '../lib/view'
import { Sheet } from './Sheet'
import { Info } from './Info'
import { Choice } from './Choice'

const field = 'min-h-11 w-full rounded-xl border-2 border-line bg-card px-3 text-base font-medium text-ink'
const small = 'press flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-line px-3 text-sm font-bold'
const EMPTY_SET: ReadonlySet<string> = new Set()

function useDocCache(docs: TripDocument[], override?: ReadonlySet<string>): ReadonlySet<string> | null {
  const key = docs.map((d) => d.file).filter(Boolean).join('|')
  const [saved, setSaved] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    if (override !== undefined || !key) return
    let active = true
    let seq = 0
    const check = () => {
      const id = ++seq
      void savedDocFiles(docs).then((set) => {
        if (active && id === seq) setSaved(set)
      })
    }
    check()
    const off = onDocCacheChange(check)
    window.addEventListener('hashchange', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      off()
      window.removeEventListener('hashchange', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [key, override]) // eslint-disable-line react-hooks/exhaustive-deps
  return override ?? (key ? saved : EMPTY_SET)
}

/** Opens a document inside the app when it can, and says plainly when it can't. */
export function DocViewer({ doc, onClose, onDelete }: { doc: TripDocument; onClose: () => void; onDelete?: (d: TripDocument) => void }) {
  const preview = doc.file ? null : previewUrl(doc.link)
  const href = docHref(doc)
  const [copied, setCopied] = useState(false)
  return (
    <Sheet
      title={doc.title}
      wide
      onClose={onClose}
      footer={
        <div className="flex flex-wrap gap-2">
          <a href={href} target="_blank" rel="noreferrer" className={`${small} border-teal bg-teal text-on-teal`}><Icon name="link" size={16} />Open</a>
          {doc.link && <button onClick={() => { void navigator.clipboard?.writeText(doc.link); setCopied(true) }} className={small}><Icon name="copy" size={16} />{copied ? 'Copied' : 'Copy link'}</button>}
          {onDelete && <button data-edit onClick={() => { onDelete(doc); onClose() }} className={`${small} ml-auto text-muted`}>Delete</button>}
        </div>
      }
    >
      <p className="mb-3 text-sm font-semibold text-muted">{[doc.kind, doc.forWho ? `${doc.forWho}'s` : 'For both', doc.fileName].filter(Boolean).join(', ')}</p>
      {doc.notes && <p className="mb-3 leading-snug">{doc.notes}</p>}
      {doc.file && isImage(doc.file) && <img src={doc.file} alt={doc.title} className="w-full rounded-card" />}
      {doc.file && isPdf(doc.file) && <iframe title={doc.title} src={doc.file} className="h-[60dvh] w-full rounded-card border-2 border-line bg-white" />}
      {preview && (
        <>
          <iframe title={doc.title} src={preview} allow="autoplay" className="h-[60dvh] w-full rounded-card border-2 border-line bg-white" />
          <p className="mt-1 flex items-center gap-1 text-[13px] text-muted">Google Drive<Info label="About Drive files">Shows when you have signal and are signed in to an account it's shared with. For no signal, upload a copy.</Info></p>
        </>
      )}
      {!doc.file && !preview && <p className="rounded-card bg-card p-4 leading-snug">Opens on its own site.</p>}
    </Sheet>
  )
}

/** The documents on a card, as small tappable links with their offline cache status. */
export function DocLinks({ docs, onOpen, cachedFiles }: { docs: TripDocument[]; onOpen: (d: TripDocument) => void; cachedFiles?: ReadonlySet<string> }) {
  const saved = useDocCache(docs, cachedFiles)
  if (!docs.length || VIEW) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {docs.map((d) => {
        const status = docOfflineStatus(d, saved)
        const hasBadge = status === 'cached' || status === 'uncached' || status === 'link-only'
        return (
          <button key={d.id} onClick={() => onOpen(d)} className={`press flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-paper ${hasBadge ? 'pl-3 pr-2' : 'px-3'} text-sm font-bold text-teal`}>
            <span className="shrink-0"><Icon name="doc" size={15} /></span>
            <span className="min-w-0 truncate">{d.title}</span>
            {status === 'cached' && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ok/15 px-2 py-0.5 text-[11px] font-bold text-ok">
                <Icon name="check" size={11} />Offline
              </span>
            )}
            {status === 'uncached' && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hot/12 px-2 py-0.5 text-[11px] font-bold text-hot">
                <Icon name="offline" size={11} />Not saved
              </span>
            )}
            {status === 'link-only' && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-muted">
                <Icon name="link" size={11} />Needs signal
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export interface NewDoc {
  Title: string
  Kind: string
  For: string
  Link: string
  File: string
  'File name': string
  'Linked to': string
  Notes: string
}

/** Add a document by link or upload, and say what it belongs to. */
export function AddDoc({ trip, linkTo = '', onSave, onClose }: { trip: Trip; linkTo?: string; onSave: (d: NewDoc) => void; onClose: () => void }) {
  const [file, setFile] = useState<{ file: string; fileName: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const upload = async (f: File) => {
    setError('')
    if (f.size > 20 * 1024 * 1024) return setError('That file is over 20 MB.')
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', f)
      const res = await fetch(`/api/trips/${trip.id}/files`, { method: 'POST', body: form, credentials: 'same-origin' })
      const body = (await res.json().catch(() => ({}))) as { file?: string; fileName?: string; error?: string }
      if (!res.ok || !body.file) setError(body.error ?? 'Could not upload. Try again.')
      else {
        setFile({ file: body.file, fileName: body.fileName ?? f.name })
        if (!title) setTitle(f.name.replace(/\.[a-z0-9]+$/i, ''))
      }
    } catch {
      setError('Uploading needs signal. You can add a Drive link instead, or try again later.')
    } finally {
      setUploading(false)
    }
  }
  const owners = [
    ...trip.bookings.map((b) => ({ id: b.id, label: b.what, group: 'Bookings' })),
    ...trip.checklist.map((c) => ({ id: c.id, label: c.task, group: 'Checklist' })),
  ]
  return (
    <Sheet title="Add a document" onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const d = new FormData(e.currentTarget)
          const link = String(d.get('link') ?? '').trim()
          if (!link && !file) return setError('Add a link or upload a file.')
          onSave({ Title: title.trim(), Kind: String(d.get('kind')), For: String(d.get('for')), Link: link, File: file?.file ?? '', 'File name': file?.fileName ?? '', 'Linked to': String(d.get('owner') ?? ''), Notes: String(d.get('notes') ?? '').trim() })
          onClose()
        }}
      >
        <label className="text-sm text-muted">Google Drive or other link
          <input name="link" type="url" inputMode="url" placeholder="https://drive.google.com/..." autoComplete="off" className={`mt-1 ${field}`} />
        </label>
        <div className="flex items-center gap-3">
          <span className="h-0.5 flex-1 bg-line" /><span className="text-sm font-bold text-muted">or</span><span className="h-0.5 flex-1 bg-line" />
        </div>
        <label className={`${small} cursor-pointer ${file ? 'border-teal text-teal' : ''}`}>
          <Icon name={file ? 'check' : 'upload'} size={16} />{uploading ? 'Uploading...' : file ? file.fileName : 'Upload a PDF or photo'}
          <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        </label>
        <p className="-mt-1 flex items-center gap-1 text-[13px] text-muted">Link or upload?<Info label="Link or upload">Uploads are kept on both phones for no signal, behind the site password. Drive links keep Google's own sign-in but need signal.</Info></p>
        <label className="text-sm text-muted">Title
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Like Air New Zealand e-ticket" autoComplete="off" className={`mt-1 ${field}`} />
        </label>
        <Choice label="Kind" name="kind" defaultValue="Confirmation" options={ENUMS.documentKind.map((k) => ({ value: k, label: k }))} />
        <Choice label="Whose" name="for" defaultValue="" options={[{ value: '', label: 'Both' }, ...trip.travellers.map((n) => ({ value: n, label: n }))]} />
        <Choice label="Belongs to" name="owner" variant="list" defaultValue={linkTo} options={[{ value: '', label: 'Nothing in particular' }, ...owners.map((o) => ({ value: o.id, label: o.label, hint: o.group === 'Bookings' ? 'Booking' : 'Checklist' }))]} />
        <label className="text-sm text-muted">Notes
          <input name="notes" autoComplete="off" className={`mt-1 ${field}`} />
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-hot">{error}</p>}
        <p className="text-[13px] text-muted">Don't add passports, licences or cards.</p>
        <button disabled={uploading} className="press min-h-12 rounded-2xl bg-hot font-bold text-white disabled:opacity-60">Save document</button>
      </form>
    </Sheet>
  )
}

/** Every document, grouped by kind. */
export function DocList({ trip, onOpen, onAdd }: { trip: Trip; onOpen: (d: TripDocument) => void; onAdd: () => void }) {
  const kinds = [...new Set(trip.documents.map((d) => d.kind || 'Other'))]
  const owner = (d: TripDocument) => d.linkedTo.map((id) => trip.bookings.find((b) => b.id === id)?.what ?? trip.checklist.find((c) => c.id === id)?.task ?? trip.items.find((i) => i.id === id)?.plan).filter(Boolean).join(', ')
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
      <button data-edit onClick={onAdd} className="press flex min-h-11 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line font-bold text-teal lg:col-span-2"><Icon name="plus" size={18} />Add a document</button>
      {!trip.documents.length && (
        <div className="rounded-card bg-card px-4 py-3 lg:col-span-2">
          <p className="text-lg font-extrabold">Confirmations, tickets, insurance</p>
          <p className="mt-1 leading-snug text-muted">Linked to a booking, a document shows on it and in the Wallet.</p>
        </div>
      )}
      {kinds.map((k) => (
        <section key={k} aria-label={k}>
          <h2 className="font-hand mb-1 px-1 text-teal">{k}</h2>
          <ul className="shadow-card rounded-card bg-card">
            {trip.documents.filter((d) => (d.kind || 'Other') === k).map((d) => (
              <li key={d.id} className="border-b-2 border-dashed border-line last:border-b-0">
                <button onClick={() => onOpen(d)} className="press flex min-h-12 w-full items-center gap-3 px-3.5 py-2.5 text-left">
                  <span className="text-teal"><Icon name="doc" size={22} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug font-bold">{d.title}</span>
                    <span className="block truncate text-[13px] font-semibold text-muted">{[d.forWho && `${d.forWho}'s`, owner(d), d.file ? 'Saved for no signal' : previewUrl(d.link) ? 'Google Drive' : ''].filter(Boolean).join(', ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
