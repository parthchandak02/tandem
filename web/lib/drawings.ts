import { DEFAULT_DRAWING, isDrawingLink, isDrawingName } from '../../shared/drawings'
import type { Day } from '../../shared/trip'

// Bundled with the app, so every picture works offline. Each drawing comes twice, made by
// scripts/drawings.mjs: <name>.<version>.svg moves a little, <name>.<version>.still.svg doesn't.
// The version is in the name because phones keep old pictures cached by name.
const files = import.meta.glob('../drawings/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const moving: Record<string, string> = {}
const still: Record<string, string> = {}
for (const [file, url] of Object.entries(files)) {
  const m = /([\w-]+)\.v\d+(\.still)?\.svg$/.exec(file)
  if (m) (m[2] ? still : moving)[m[1]] = url
}

const pick = (set: Record<string, string>, day: Pick<Day, 'drawing'>) => {
  const v = day.drawing.trim()
  if (isDrawingLink(v)) return v
  return set[isDrawingName(v) ? v : DEFAULT_DRAWING] ?? set[DEFAULT_DRAWING]
}

/** The picture at the top of a day: its own link, else its named drawing, else the trail. */
export function dayDrawing(day: Pick<Day, 'drawing'>): string {
  return pick(moving, day)
}

/** The same picture with nothing moving: for days out of view and for people who ask for less
 * motion. A moving picture repaints itself several times a second, so only the day in view should
 * move. A day's own image link is returned as it is. */
export function dayDrawingStill(day: Pick<Day, 'drawing'>): string {
  return pick(still, day)
}
