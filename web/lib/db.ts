// The phone's own copy of a trip. Screens read from here, never from the network.
import Dexie, { type Table } from 'dexie'
import type { Change } from '../../shared/changes'
import type { TripDoc } from '../../shared/doc'

export type StoredDoc = TripDoc & { version: number }

export interface Conflict {
  id: string
  change: Change
  current: string
  by: string
}

class TandemDb extends Dexie {
  docs!: Table<StoredDoc, string>
  outbox!: Table<Change, string>
  conflicts!: Table<Conflict, string>
  prefs!: Table<{ key: string; value: string }, string>

  constructor() {
    super('tandem')
    this.version(1).stores({ docs: 'tripId', outbox: 'id, at', conflicts: 'id', prefs: 'key' })
  }
}

export const db = new TandemDb()

export const getPref = async (key: string) => (await db.prefs.get(key))?.value ?? null
export const setPref = (key: string, value: string) => db.prefs.put({ key, value })
