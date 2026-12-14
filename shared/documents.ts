// Documents: confirmations, tickets, insurance and the like. A document is a link (usually Google
// Drive, which keeps its own sign-in) or a copy uploaded to the Mac mini, which also works offline.

import type { Trip, TripDocument } from './trip'

/** Google Drive and Docs pages that can show inside Tandem, as their preview address. */
export function previewUrl(link: string): string | null {
  let u: URL
  try {
    u = new URL(link)
  } catch {
    return null
  }
  if (u.hostname === 'drive.google.com') {
    const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get('id')
    return id ? `https://drive.google.com/file/d/${id}/preview` : null
  }
  if (u.hostname === 'docs.google.com') {
    const m = u.pathname.match(/^\/(document|spreadsheets|presentation)\/d\/([\w-]+)/)
    return m ? `https://docs.google.com/${m[1]}/d/${m[2]}/preview` : null
  }
  return null
}

export const isImage = (path: string) => /\.(jpe?g|png|webp|gif|heic)$/i.test(path)
export const isPdf = (path: string) => /\.pdf$/i.test(path)

/** The ids plus the items, stays and flights that belong to any of them as a booking, since a
 *  booking's confirmation is often linked to its item or stay rather than the booking itself. */
const withBookedRows = (trip: Trip, ids: string[]): string[] => [
  ...ids,
  ...trip.bookings.filter((b) => ids.includes(b.id)).flatMap((b) => b.itemIds),
  ...[...trip.items, ...trip.stays, ...trip.flights].filter((r) => r.bookingId && ids.includes(r.bookingId)).map((r) => r.id),
]

/** The documents that belong to a booking, item, stay or task.
 *  For a booking id this also includes documents linked to its items, stays and flights. */
export const docsFor = (trip: Trip, ...ids: string[]): TripDocument[] => {
  const all = withBookedRows(trip, ids)
  return trip.documents.filter((d) => d.linkedTo.some((x) => all.includes(x)))
}

/** Where a document opens: the uploaded copy first, since it works with no signal. */
export const docHref = (d: TripDocument) => d.file || d.link

/** True when at least one linked document has an uploaded file copy that opens with no signal.
 *  For a booking id this also counts files linked to its items, stays and flights. */
export const hasOfflineDoc = (trip: Trip, ...ids: string[]): boolean =>
  docsFor(trip, ...ids).some((d) => Boolean(d.file))

/** Booked bookings that still lack an uploaded confirmation file (link-only or no document). */
export const missingOfflineDocs = (trip: Trip) =>
  trip.bookings.filter((b) => b.booked && !hasOfflineDoc(trip, b.id))

const DOC_CACHE = 'documents'

export type DocOfflineStatus = 'cached' | 'uncached' | 'link-only' | 'checking' | 'none'

/** Whether a document is cached locally on this phone, still needs saving, or only has a web link. */
export function docOfflineStatus(doc: Pick<TripDocument, 'file' | 'link'>, cachedFiles?: ReadonlySet<string> | null): DocOfflineStatus {
  if (doc.file) {
    if (cachedFiles == null) return 'checking'
    return cachedFiles.has(doc.file) ? 'cached' : 'uncached'
  }
  return doc.link ? 'link-only' : 'none'
}

const docCacheListeners = new Set<() => void>()

/** Subscribes to local documents cache updates written by cacheDocFile. */
export function onDocCacheChange(fn: () => void): () => void {
  docCacheListeners.add(fn)
  return () => {
    docCacheListeners.delete(fn)
  }
}

function notifyDocCacheChange() {
  for (const fn of docCacheListeners) fn()
}

/** True for a real uploaded document response: HTTP 2xx, not redirected, and not an HTML page. */
export const isValidDocResponse = (res: Response | null | undefined): res is Response =>
  Boolean(res?.ok && !res.redirected && !(res.headers?.get('content-type') ?? '').toLowerCase().includes('text/html'))

/** True when the phone's documents cache holds a non-HTML copy of this file; evicts any HTML or redirected entry. */
export async function hasSavedDoc(file: string): Promise<boolean> {
  if (!file || typeof caches === 'undefined') return false
  try {
    const cache = await caches.open(DOC_CACHE)
    const hit = (await cache.match(file)) ?? (await caches.match?.(file))
    if (!hit || isValidDocResponse(hit)) return Boolean(hit)
    await cache.delete?.(file)
  } catch { /* ignore cache errors */ }
  return false
}

/** Returns the set of uploaded document file paths currently cached locally on this phone. */
export async function savedDocFiles(docs: Pick<TripDocument, 'file'>[]): Promise<Set<string>> {
  const files = [...new Set(docs.map((d) => d.file).filter(Boolean))]
  if (!files.length || typeof caches === 'undefined') return new Set()
  const hits = await Promise.all(files.map(async (f) => ((await hasSavedDoc(f)) ? f : null)))
  return new Set(hits.filter((f): f is string => f !== null))
}

/** Fetches and stores an uploaded document in the phone's documents cache, rejecting redirects and HTML. */
export async function cacheDocFile(file: string): Promise<boolean> {
  if (!file || typeof caches === 'undefined') return false
  if (await hasSavedDoc(file)) return true
  const res = await fetch(file, { credentials: 'same-origin' }).catch(() => null)
  if (!isValidDocResponse(res)) {
    await caches.open(DOC_CACHE).then((c) => c.delete?.(file)).catch(() => false)
    return false
  }
  return caches
    .open(DOC_CACHE)
    .then((c) =>
      c.put(file, res).then(() => {
        notifyDocCacheChange()
        return true
      }),
    )
    .catch(() => false)
}

/** The booking's confirmation email in Gmail, when one was linked, and where to manage it. */
export const bookingLinks = (trip: Trip, bookingId: string) => {
  const b = trip.bookings.find((x) => x.id === bookingId)
  const docs = docsFor(trip, bookingId)
  const email = docs.find((d) => /^https:\/\/mail\.google\.com\//.test(d.link))?.link ?? ''
  return { email, manage: b?.link ?? '' }
}
