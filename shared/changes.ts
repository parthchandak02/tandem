// Change records: the only way the phone edits a trip. Queued offline, applied per cell on the server.

import { canonical, type Row, type TripDoc } from './doc'
import { ID_PREFIX, LIST_COLUMNS, TICK_COLUMNS, type DataTab } from './format'

export interface SetChange {
  op: 'set'
  id: string
  tripId: string
  tab: DataTab
  rowId: string
  column: string
  newValue: string
  oldValue: string
  at: string
}
export interface AddChange {
  op: 'add'
  id: string
  tripId: string
  tab: DataTab
  rowId: string
  row: Row
  at: string
}
export type Change = SetChange | AddChange

export type ResultStatus = 'applied' | 'merged' | 'conflict' | 'missing'

export interface ChangeResult {
  id: string
  status: ResultStatus
  /** On conflict: what the sheet holds now, and who last wrote that row. */
  current?: string
  by?: string
}

export function newRowId(tab: DataTab, random = crypto.getRandomValues(new Uint32Array(1))[0]): string {
  return `${ID_PREFIX[tab]}-${random.toString(36).padStart(6, '0').slice(-6)}`
}

export const parseList = (raw: string) => raw.split(',').map((v) => v.trim()).filter(Boolean)

/** Applies only what this edit added or removed, so it can't undo the other person's vote. */
export function mergeList(current: string, base: string, next: string): string {
  const was = parseList(base)
  const now = parseList(next)
  const added = now.filter((v) => !was.includes(v))
  const removed = was.filter((v) => !now.includes(v))
  const kept = parseList(current).filter((v) => !removed.includes(v))
  return [...kept, ...added.filter((v) => !kept.includes(v))].join(', ')
}

/** The per-cell rule from the spec, in one pure function the Worker and tests share. */
export function decide(change: SetChange, currentRaw: string): { status: ResultStatus; write: boolean; value?: string } {
  if (LIST_COLUMNS.has(change.column)) {
    const value = mergeList(currentRaw, change.oldValue, change.newValue)
    return { status: 'applied', write: value !== currentRaw, value }
  }
  const current = canonical(change.column, currentRaw)
  const next = canonical(change.column, change.newValue)
  const base = canonical(change.column, change.oldValue)
  if (current === next) return { status: 'applied', write: false } // A retry, or both made the same edit.
  if (TICK_COLUMNS.has(change.column)) {
    // A tick from either person wins. An untick only lands if nobody re-ticked since.
    if (next === 'TRUE') return { status: 'applied', write: true }
    return current === base ? { status: 'applied', write: true } : { status: 'merged', write: false }
  }
  return current === base ? { status: 'applied', write: true } : { status: 'conflict', write: false }
}

/** Overlays queued edits on a server doc, so the UI never shows a tick un-happening. */
export function overlay(doc: TripDoc, changes: Change[]): TripDoc {
  if (!changes.length) return doc
  const ordered =
    changes.length > 1 ? [...changes].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)) : changes
  const tabs = { ...doc.tabs }
  const touched = new Set<DataTab>()
  const editable = (tab: DataTab) => {
    if (!touched.has(tab)) {
      tabs[tab] = (tabs[tab] ?? []).map((r) => ({ ...r }))
      touched.add(tab)
    }
    return tabs[tab]
  }
  for (const c of ordered) {
    if (c.tripId !== doc.tripId) continue
    const rows = editable(c.tab)
    const existing = rows.find((r) => r.ID === c.rowId)
    if (c.op === 'add') {
      if (!existing) rows.push({ ...c.row, ID: c.rowId })
    } else if (existing) {
      existing[c.column] = c.newValue
    }
  }
  return { ...doc, tabs }
}
