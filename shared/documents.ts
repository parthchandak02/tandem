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

/** The documents that belong to a booking, item, stay or task. */
export const docsFor = (trip: Trip, ...ids: string[]): TripDocument[] =>
  trip.documents.filter((d) => d.linkedTo.some((x) => ids.includes(x)))

/** Where a document opens: the uploaded copy first, since it works with no signal. */
export const docHref = (d: TripDocument) => d.file || d.link
