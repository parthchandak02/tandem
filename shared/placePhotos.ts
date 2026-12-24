// A place's photos. The main one keeps its own Photo and Photo credit columns, because a day opens
// with it; the rest sit in Photos, one per line as "address | credit". Each photo has its own
// photographer, so the credit travels with the photo.
import type { Row } from './doc'

export interface Photo { src: string; credit: string }

/** Two or three photos say what a place is like; more is a gallery to get lost in (Parth, 24 Dec 2026). */
export const PLACE_PHOTOS = 3

export function readPlacePhotos(row: Row): Photo[] {
  const main = row.Photo ? [{ src: row.Photo, credit: row['Photo credit'] ?? '' }] : []
  const rest = (row.Photos ?? '').split('\n').flatMap((line) => {
    const [src, ...credit] = line.split('|')
    return src.trim() ? [{ src: src.trim(), credit: credit.join('|').trim() }] : []
  })
  const seen = new Set<string>()
  return [...main, ...rest].filter((p) => !seen.has(p.src) && !!seen.add(p.src))
}

export function writePlacePhotos(photos: Photo[]): { Photo: string; 'Photo credit': string; Photos: string } {
  const [main, ...rest] = photos
  return { Photo: main?.src ?? '', 'Photo credit': main?.credit ?? '', Photos: rest.map((p) => `${p.src} | ${p.credit.replace(/\s+/g, ' ')}`).join('\n') }
}
