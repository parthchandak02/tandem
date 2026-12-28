import { sampleRaw } from '../sample/sample-trip'
import { buildDoc, type RawValues, type TripDoc } from '../shared/doc'
import { COLUMNS, type DataTab } from '../shared/format'
import { parseTrip, type Trip } from '../shared/trip'

export const doc = (raw: RawValues = sampleRaw()): TripDoc =>
  buildDoc('sample', 'sheet-1', raw, '2027-01-05T10:00:00Z')

export const trip = (edit?: (raw: RawValues) => void): Trip => {
  const raw = sampleRaw()
  edit?.(raw)
  return parseTrip(doc(raw))
}

/** Sets a cell by row ID and header. */
export function setCell(raw: RawValues, tab: DataTab, id: string, column: string, value: string) {
  const rows = raw[tab]!
  const row = rows.find((r) => r[0] === id)
  if (!row) throw new Error(`no row ${id}`)
  row[COLUMNS[tab].indexOf(column)] = value
}

export function addRow(raw: RawValues, tab: DataTab, cells: Record<string, string>) {
  raw[tab]!.push(COLUMNS[tab].map((c) => cells[c] ?? ''))
}

/** The offline mark on a document's pill in rendered HTML, or empty when it has none. */
export const docMark = (html: string, title: string) =>
  html.split('<button').find((b) => b.includes(`>${title}</span>`))?.match(/title="([^"]+)"/)?.[1] ?? ''
