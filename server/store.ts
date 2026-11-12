// SQLite store. Plain tables and plain SQL, so this file is the only thing to change if Tandem
// ever moves to D1. Each row keeps its cells as JSON, keyed by the same column names as the format.
import { DatabaseSync } from 'node:sqlite'
import { decide, type Change, type ChangeResult } from '../shared/changes'
import type { Row, TripDoc } from '../shared/doc'
import { DATA_TABS, type DataTab } from '../shared/format'
import { blankPerson, cleanPerson, type Person } from '../shared/people'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  settings TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS people (
  name TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  who TEXT NOT NULL,
  zone TEXT NOT NULL,
  sub TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_sent (
  endpoint TEXT NOT NULL,
  key TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (endpoint, key)
);
CREATE TABLE IF NOT EXISTS rows (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  tab TEXT NOT NULL,
  id TEXT NOT NULL,
  position INTEGER NOT NULL,
  cells TEXT NOT NULL,
  PRIMARY KEY (trip_id, tab, id)
);
`

export interface PushSub {
  endpoint: string
  who: string
  zone: string
  sub: { endpoint: string; keys: { p256dh: string; auth: string } }
}

export interface TripSummary {
  id: string
  name: string
  startDate: string
  endDate: string
}

export class Store {
  private db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    this.db.exec(SCHEMA)
  }

  close() {
    this.db.close()
  }

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const out = fn()
      this.db.exec('COMMIT')
      return out
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  /** Replaces a whole trip. Used by the seed and by the one-time import. */
  putTrip(id: string, settings: Record<string, string>, tabs: Record<DataTab, Row[]>, at: string) {
    this.tx(() => {
      this.db.prepare('DELETE FROM trips WHERE id = ?').run(id)
      this.db.prepare('INSERT INTO trips (id, settings, updated_at) VALUES (?, ?, ?)').run(id, JSON.stringify(settings), at)
      const insert = this.db.prepare('INSERT INTO rows (trip_id, tab, id, position, cells) VALUES (?, ?, ?, ?, ?)')
      for (const tab of DATA_TABS) {
        (tabs[tab] ?? []).forEach((row, i) => insert.run(id, tab, row.ID, i, JSON.stringify(row)))
      }
    })
  }

  /** Changes trip-wide settings like the name or exchange rate. Bumps the version so phones refetch. */
  updateSettings(id: string, patch: Record<string, string>, at: string): Record<string, string> | null {
    return this.tx(() => {
      const row = this.db.prepare('SELECT settings FROM trips WHERE id = ?').get(id) as { settings: string } | undefined
      if (!row) return null
      const settings = { ...(JSON.parse(row.settings) as Record<string, string>), ...patch }
      this.db.prepare('UPDATE trips SET settings = ?, version = version + 1, updated_at = ? WHERE id = ?').run(JSON.stringify(settings), at, id)
      return settings
    })
  }

  deleteTrip(id: string) {
    this.db.prepare('DELETE FROM trips WHERE id = ?').run(id)
  }

  /** Travellers' standing details, shared across every trip they're on. */
  people(): Person[] {
    const rows = this.db.prepare('SELECT name, data FROM people').all() as { name: string; data: string }[]
    return rows.map((r) => cleanPerson(r.name, JSON.parse(r.data)))
  }

  person(name: string): Person {
    const row = this.db.prepare('SELECT data FROM people WHERE name = ?').get(name) as { data: string } | undefined
    return row ? cleanPerson(name, JSON.parse(row.data)) : blankPerson(name)
  }

  putPerson(person: Person, at: string): Person {
    const saved = cleanPerson(person.name, { ...person, updatedAt: at })
    this.db.prepare('INSERT INTO people (name, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(saved.name, JSON.stringify(saved), at)
    return saved
  }

  /** Small saved values, like the day's weather for a trip. */
  getKv<T>(key: string): T | null {
    const row = this.db.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined
    return row ? (JSON.parse(row.value) as T) : null
  }

  putKv(key: string, value: unknown) {
    this.db.prepare('INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(key, JSON.stringify(value), new Date().toISOString())
  }

  /** Phones that asked for notifications. One row per phone, so a new zone replaces the old one. */
  pushSubs(): PushSub[] {
    const rows = this.db.prepare('SELECT endpoint, who, zone, sub FROM push_subs').all() as { endpoint: string; who: string; zone: string; sub: string }[]
    return rows.map((r) => ({ endpoint: r.endpoint, who: r.who, zone: r.zone, sub: JSON.parse(r.sub) }))
  }

  putPushSub(s: PushSub) {
    this.db.prepare('INSERT INTO push_subs (endpoint, who, zone, sub, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET who = excluded.who, zone = excluded.zone, sub = excluded.sub, updated_at = excluded.updated_at').run(s.endpoint, s.who, s.zone, JSON.stringify(s.sub), new Date().toISOString())
  }

  deletePushSub(endpoint: string) {
    this.db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(endpoint)
    this.db.prepare('DELETE FROM push_sent WHERE endpoint = ?').run(endpoint)
  }

  /** Records a notification as sent. False when it already was, so each goes out once. */
  markSent(endpoint: string, key: string): boolean {
    const r = this.db.prepare('INSERT OR IGNORE INTO push_sent (endpoint, key, at) VALUES (?, ?, ?)').run(endpoint, key, new Date().toISOString())
    return r.changes > 0
  }

  unmarkSent(endpoint: string, key: string) {
    this.db.prepare('DELETE FROM push_sent WHERE endpoint = ? AND key = ?').run(endpoint, key)
  }

  listTrips(): TripSummary[] {
    const rows = this.db.prepare('SELECT id, settings FROM trips').all() as { id: string; settings: string }[]
    return rows
      .map((r) => {
        const s = JSON.parse(r.settings) as Record<string, string>
        return { id: r.id, name: s['name'] ?? r.id, startDate: s['start date'] ?? '', endDate: s['end date'] ?? '' }
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
  }

  version(tripId: string): number | null {
    const row = this.db.prepare('SELECT version FROM trips WHERE id = ?').get(tripId) as { version: number } | undefined
    return row?.version ?? null
  }

  getDoc(tripId: string, at: string): (TripDoc & { version: number }) | null {
    const trip = this.db.prepare('SELECT settings, version FROM trips WHERE id = ?').get(tripId) as
      | { settings: string; version: number }
      | undefined
    if (!trip) return null
    const tabs = Object.fromEntries(DATA_TABS.map((t) => [t, [] as Row[]])) as Record<DataTab, Row[]>
    const rows = this.db.prepare('SELECT tab, cells FROM rows WHERE trip_id = ? ORDER BY position').all(tripId) as {
      tab: DataTab
      cells: string
    }[]
    for (const r of rows) tabs[r.tab].push(JSON.parse(r.cells))
    return {
      tripId,
      sheetId: '',
      fetchedAt: at,
      settings: JSON.parse(trip.settings),
      tabs,
      orphans: [],
      overviewTotal: null,
      missingTabs: [],
      version: trip.version,
    }
  }

  /** One transaction, so a check and its write can't interleave with another person's edit. */
  applyChanges(tripId: string, who: string, changes: Change[]): { results: ChangeResult[]; version: number } | null {
    if (this.version(tripId) === null) return null
    return this.tx(() => {
      const results: ChangeResult[] = []
      let wrote = false
      const read = this.db.prepare('SELECT cells FROM rows WHERE trip_id = ? AND tab = ? AND id = ?')
      const update = this.db.prepare('UPDATE rows SET cells = ? WHERE trip_id = ? AND tab = ? AND id = ?')
      const nextPos = this.db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM rows WHERE trip_id = ? AND tab = ?')
      const insert = this.db.prepare('INSERT INTO rows (trip_id, tab, id, position, cells) VALUES (?, ?, ?, ?, ?)')

      for (const c of changes) {
        const existing = read.get(tripId, c.tab, c.rowId) as { cells: string } | undefined
        if (c.op === 'add') {
          if (!existing) {
            const { p } = nextPos.get(tripId, c.tab) as { p: number }
            const row = { ...c.row, ID: c.rowId, 'Updated at': c.at, 'Updated by': who }
            insert.run(tripId, c.tab, c.rowId, p, JSON.stringify(row))
            wrote = true
          }
          results.push({ id: c.id, status: 'applied' })
          continue
        }
        if (!existing) {
          results.push({ id: c.id, status: 'missing' })
          continue
        }
        const row = JSON.parse(existing.cells) as Row
        const verdict = decide(c, row[c.column] ?? '')
        if (verdict.write) {
          row[c.column] = verdict.value ?? c.newValue
          row['Updated at'] = c.at
          row['Updated by'] = who
          update.run(JSON.stringify(row), tripId, c.tab, c.rowId)
          wrote = true
        }
        results.push(
          verdict.status === 'conflict'
            ? { id: c.id, status: 'conflict', current: row[c.column] ?? '', by: row['Updated by'] ?? '' }
            : { id: c.id, status: verdict.status },
        )
      }
      if (wrote) {
        this.db.prepare('UPDATE trips SET version = version + 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), tripId)
      }
      return { results, version: this.version(tripId) as number }
    })
  }
}
