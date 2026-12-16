import { DEFAULT_DRAWING, isDrawingLink, isDrawingName } from '../../shared/drawings'
import type { Day } from '../../shared/trip'

// Bundled with the app, so every picture works offline.
const files = import.meta.glob('../drawings/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const byName = Object.fromEntries(Object.entries(files).map(([file, url]) => [file.split('/').pop()!.replace(/\.svg$/, ''), url]))

/** The picture at the top of a day: its own link, else its named drawing, else the trail. */
export function dayDrawing(day: Pick<Day, 'drawing'>): string {
  const v = day.drawing.trim()
  if (isDrawingLink(v)) return v
  return byName[isDrawingName(v) ? v : DEFAULT_DRAWING] ?? byName[DEFAULT_DRAWING]
}
