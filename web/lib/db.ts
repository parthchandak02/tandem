// The phone's own copy of a trip. Screens read from here, never from the network.
import { VIEW } from './view'
import Dexie, { type Table } from 'dexie'
import type { Change } from '../../shared/changes'
import type { TripDoc } from '../../shared/doc'
import type { Lines } from '../../shared/map'

export type StoredDoc = TripDoc & { version: number }

export interface Conflict {
  id: string
  change: Change
  current: string
  by: string
}

export interface StoredLines {
  tripId: string
  etag: string
  lines: Lines
}

class TandemDb extends Dexie {
  docs!: Table<StoredDoc, string>
  outbox!: Table<Change, string>
  conflicts!: Table<Conflict, string>
  prefs!: Table<{ key: string; value: string }, string>
  lines!: Table<StoredLines, string>

  constructor() {
    // The view-only copy keeps its own store, so opening /view on a traveller's phone never
    // replaces their full copy of the trip with the redacted one.
    super(VIEW ? 'tandem-view' : 'tandem')
    this.version(1).stores({ docs: 'tripId', outbox: 'id, at', conflicts: 'id', prefs: 'key' })
    this.version(2).stores({ lines: 'tripId' })
  }
}

export const db = new TandemDb()

export const getPref = async (key: string) => (await db.prefs.get(key))?.value ?? null
export const setPref = (key: string, value: string) => db.prefs.put({ key, value })
