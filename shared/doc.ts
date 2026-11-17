// Raw sheet values -> TripDoc. A TripDoc is what the Worker serves and the phone stores.
// It keeps every cell as a string so offline edits can be overlaid on it, then parsed.

import { COLUMNS, COLUMN_TYPES, DATA_TABS, type DataTab } from './format'

export type Row = Record<string, string>

export interface TripDoc {
  tripId: string
  sheetId: string
  fetchedAt: string
  settings: Record<string, string>
  tabs: Record<DataTab, Row[]>
  /** Rows with cells but no ID. Someone typed them in by hand, or the row is broken. */
  orphans: { tab: DataTab; row: number; text: string }[]
  overviewTotal: number | null
  missingTabs: string[]
}

export type RawValues = Partial<Record<DataTab | 'Trip' | 'Overview', string[][]>>

export const ID_PATTERN = /^[a-z]{2}-[0-9a-z]+$/

const lc = (s: string) => s.trim().toLowerCase()

export function parseTab(tab: DataTab, values: string[][] | undefined): {
  rows: Row[]
  orphans: TripDoc['orphans']
  rowIndex: Map<string, number>
  headers: string[]
} {
  const rows: Row[] = []
  const orphans: TripDoc['orphans'] = []
  const rowIndex = new Map<string, number>()
  if (!values?.length) return { rows, orphans, rowIndex, headers: [] }

  const headerAt = values.findIndex((r) => r.some((c) => lc(c ?? '') === 'id'))
  if (headerAt < 0) return { rows, orphans, rowIndex, headers: [] }
  const headers = values[headerAt].map((h) => (h ?? '').trim())

  const known = new Map(COLUMNS[tab].map((c) => [lc(c), c]))
  const fields = headers.map((h) => known.get(lc(h)))
  const idAt = fields.indexOf('ID')

  for (let i = headerAt + 1; i < values.length; i++) {
    const cells = values[i] ?? []
    const cell = (cells[idAt] ?? '').trim()
    // A how-to note in column A is not an ID, so IDs must look like one.
    const id = ID_PATTERN.test(cell) ? cell : ''
    const filled = cells.filter((c) => (c ?? '').trim() !== '')
    if (!id) {
      // One filled cell is a how-to note under the table, two or more is a broken row.
      if (filled.length >= 2) orphans.push({ tab, row: i + 1, text: filled.join(' | ').slice(0, 80) })
      continue
    }
    const row: Row = {}
    fields.forEach((f, c) => {
      if (f) row[f] = (cells[c] ?? '').trim()
    })
    rows.push(row)
    rowIndex.set(id, i + 1)
  }
  return { rows, orphans, rowIndex, headers }
}

export function parseSettings(values: string[][] | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of values ?? []) {
    const key = lc(k ?? '')
    if (key && key !== 'key') out[key] = (v ?? '').trim()
  }
  return out
}

/** Reads the Total line of the human Overview budget, wherever it sits. */
export function findOverviewTotal(values: string[][] | undefined): number | null {
  for (const r of values ?? []) {
    if (lc(r[0] ?? '') === 'total') {
      const n = toNumber(r[1] ?? '')
      if (n !== null) return n
    }
  }
  return null
}

export function buildDoc(tripId: string, sheetId: string, raw: RawValues, fetchedAt: string): TripDoc {
  const tabs = {} as TripDoc['tabs']
  const orphans: TripDoc['orphans'] = []
  const missingTabs: string[] = []
  if (!raw.Trip) missingTabs.push('Trip')
  for (const tab of DATA_TABS) {
    if (!raw[tab]) missingTabs.push(tab)
    const parsed = parseTab(tab, raw[tab])
    tabs[tab] = parsed.rows
    orphans.push(...parsed.orphans)
  }
  return {
    tripId,
    sheetId,
    fetchedAt,
    settings: parseSettings(raw.Trip),
    tabs,
    orphans,
    overviewTotal: findOverviewTotal(raw.Overview),
    missingTabs,
  }
}

export function toNumber(s: string): number | null {
  const t = (s ?? '').replace(/[^0-9.-]/g, '')
  if (t === '' || t === '-' || t === '.') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Keeps a real calendar day; drops month 13, day 00, Feb 31 and the like that crash dayLabel. */
function realIsoDate(iso: string): string {
  const at = Date.parse(`${iso}T00:00:00Z`)
  if (!Number.isFinite(at)) return ''
  return new Date(at).toISOString().slice(0, 10) === iso ? iso : ''
}

/** Accepts ISO plus the long and short forms Sheets displays. Returns ISO or ''. */
export function toIsoDate(s: string): string {
  const t = (s ?? '').trim()
  if (!t) return ''
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return realIsoDate(`${iso[1]}-${iso[2]}-${iso[3]}`)
  const mdy = t.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i)
  if (mdy) {
    const m = MONTHS.indexOf(mdy[1].toLowerCase())
    if (m >= 0) return realIsoDate(`${mdy[3]}-${String(m + 1).padStart(2, '0')}-${mdy[2].padStart(2, '0')}`)
  }
  const dmy = t.match(/(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})/i)
  if (dmy) {
    const m = MONTHS.indexOf(dmy[2].toLowerCase())
    if (m >= 0) return realIsoDate(`${dmy[3]}-${String(m + 1).padStart(2, '0')}-${dmy[1].padStart(2, '0')}`)
  }
  const slash = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slash) {
    const a = Number(slash[1])
    const b = Number(slash[2])
    // Day over 12 can only be day/month/year (NZ, India). Month over 12 is month/day/year.
    // When both fit a month, keep month/day/year so existing US-style values stay put.
    const [month, day] = a > 12 ? [b, a] : [a, b]
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return ''
    return realIsoDate(`${slash[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`)
  }
  return ''
}

/** Accepts 13:30, 1:30 PM and 1 PM. Returns HH:MM or ''. */
export function toTime(s: string): string {
  const m = (s ?? '').trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])\.?m?\.?$/i)
  if (m) {
    let h = Number(m[1]) % 12
    if (m[3].toLowerCase() === 'p') h += 12
    return `${String(h).padStart(2, '0')}:${m[2] ?? '00'}`
  }
  const h24 = (s ?? '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (h24 && Number(h24[1]) < 24) return `${h24[1].padStart(2, '0')}:${h24[2]}`
  return ''
}

export function toBool(s: string): boolean {
  return /^(true|yes|1|x|✓)$/i.test((s ?? '').trim())
}

/**
 * Canonical form of a cell for comparing "is it still the value I based this edit on".
 * Display formats differ between the API, the phone and Claude, so "$14.00", "14" and
 * "14.0" must compare equal, as must "1:30 PM" and "13:30".
 */
export function canonical(column: string, value: string): string {
  const v = (value ?? '').trim()
  switch (COLUMN_TYPES[column]) {
    case 'date':
      return toIsoDate(v) || v
    case 'time':
      return toTime(v) || v
    case 'number': {
      const n = toNumber(v)
      return n === null ? v : String(n)
    }
    case 'bool':
      return toBool(v) ? 'TRUE' : 'FALSE'
    default:
      return v
  }
}
