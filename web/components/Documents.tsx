// Documents: a list by kind, a viewer that shows Drive files and uploads inside the app, an add
// form, and small links that put a document on the card it belongs to.
import { useState } from 'react'
import { docHref, docOfflineStatus, isImage, isPdf, previewUrl } from '../../shared/documents'
import { ENUMS } from '../../shared/format'
import type { Trip, TripDocument } from '../../shared/trip'
import { Icon } from './Icon'
import { VIEW } from '../lib/view'
import { Sheet } from './Sheet'
import { Info } from './Info'
import { Choice } from './Choice'
import { ui } from './ui'

const field = ui.field
const small = ui.secondary
const DOC_STATUS_META = {
  cached: { icon: 'check', label: 'Offline', style: 'bg-ok/15 text-ok' },
  uncached: { icon: 'offline', label: 'Not saved', style: 'bg-hot/12 text-hot' },
  'link-only': { icon: 'link', label: 'Needs signal', style: 'bg-card text-muted' },
} as const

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
      {doc.file && isPdf(doc.file) && <iframe title={doc.title} src={doc.file} className="h-[60dvh] w-full rounded-card border border-line bg-white" />}
      {preview && (
        <>
          <iframe title={doc.title} src={preview} allow="autoplay" className="h-[60dvh] w-full rounded-card border border-line bg-white" />
          <p className="mt-1 flex items-center gap-1 text-[13px] text-muted">Google Drive<Info label="About Drive files">Shows when you have signal and are signed in to an account it's shared with. For no signal, upload a copy.</Info></p>
        </>
      )}
      {!doc.file && !preview && <p className="rounded-card bg-card p-4 leading-snug">Opens on its own site.</p>}
    </Sheet>
  )
}

/** The documents on a card, as small tappable links. Pass cachedFiles to say which work with no signal. */
export function DocLinks({ docs, onOpen, cachedFiles, surface = 'paper' }: { docs: TripDocument[]; onOpen: (d: TripDocument) => void; cachedFiles?: ReadonlySet<string> | null; surface?: 'paper' | 'card' }) {
  if (!docs.length || VIEW) return null
  const showStatus = cachedFiles !== undefined
  const pillBg = surface === 'card' ? 'border border-line bg-card' : 'bg-paper'
  return (
    <div className="flex flex-wrap gap-1.5">
      {docs.map((d) => {
        const status = showStatus ? docOfflineStatus(d, cachedFiles) : 'none'
        const meta = status === 'cached' || status === 'uncached' || status === 'link-only' ? DOC_STATUS_META[status] : null
        return (
          <button key={d.id} onClick={() => onOpen(d)} className={`press flex min-h-11 max-w-full items-center gap-1.5 rounded-full ${pillBg} ${meta ? 'pl-3 pr-2.5' : 'px-3'} text-sm font-bold text-teal`}>
            <span className="shrink-0"><Icon name="doc" size={15} /></span>
            <span className="min-w-0 truncate">{d.title}</span>
            {meta && (
              <span title={meta.label} className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full ${meta.style}`}>
                <Icon name={meta.icon} size={13} />
                <span className="sr-only">{meta.label}</span>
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
        <button disabled={uploading} className="press min-h-12 rounded-xl bg-teal font-bold text-on-teal disabled:opacity-60">Save document</button>
      </form>
    </Sheet>
  )
}

/** Every document, each on a slim row that says what it belongs to. */
export function DocList({ trip, cachedFiles, onOpen, onAdd }: { trip: Trip; cachedFiles?: ReadonlySet<string> | null; onOpen: (d: TripDocument) => void; onAdd: () => void }) {
  const owner = (d: TripDocument) => d.linkedTo.map((id) => trip.bookings.find((b) => b.id === id)?.what ?? trip.checklist.find((c) => c.id === id)?.task ?? trip.items.find((i) => i.id === id)?.plan).filter(Boolean).join(', ')
  const [open, setOpen] = useState(false)
  if (VIEW) return null
  const unsaved = trip.documents.filter((d) => docOfflineStatus(d, cachedFiles ?? null) === 'uncached').length
  return (
    <section aria-label="Documents" className="grid gap-1.5">
      <h2 className={`${ui.label} flex items-center justify-between`}>Documents<button data-edit onClick={onAdd} aria-label="Add a document" className={ui.quiet}><Icon name="plus" size={16} />Add</button></h2>
      {trip.documents.length ? (
        <ul className={ui.card}>
          {/* Each document is already on its own booking, so the whole list waits behind one row. */}
          <li className={ui.row}>
            <button data-open onClick={() => setOpen(!open)} aria-expanded={open} className="press flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left">
              <span className="text-muted"><Icon name="doc" size={20} /></span>
              <span className="min-w-0 flex-1 text-[15px] font-semibold">All documents <span className="font-medium text-muted tabular-nums">{trip.documents.length}</span></span>
              {unsaved > 0 && <span className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-semibold ${DOC_STATUS_META.uncached.style}`}><Icon name="offline" size={13} />{unsaved} not saved</span>}
              <span className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={18} /></span>
            </button>
          </li>
          {open && trip.documents.map((d) => {
            const status = docOfflineStatus(d, cachedFiles ?? null)
            const meta = status === 'cached' || status === 'uncached' || status === 'link-only' ? DOC_STATUS_META[status] : null
            return (
              <li key={d.id} data-row={d.id} className={ui.row}>
                <button onClick={() => onOpen(d)} className="press flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left">
                  <span className="text-muted"><Icon name="doc" size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug font-semibold">{d.title}</span>
                    <span className="block truncate text-[13px] font-medium text-muted">{[d.kind, d.forWho && `${d.forWho}'s`, owner(d)].filter(Boolean).join(', ')}</span>
                  </span>
                  {meta && <span className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-semibold ${meta.style}`}><Icon name={meta.icon} size={13} />{meta.label}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      ) : <p className={`${ui.card} px-4 py-3 text-sm leading-snug text-muted`}>Insurance, visas and anything else worth having at a counter. Add a Google Drive link or upload a PDF.</p>}
    </section>
  )
}
