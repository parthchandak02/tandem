// Loads the fake sample trip into the local database. Replaces only the sample trip.
import fs from 'node:fs'
import path from 'node:path'
import { sampleRaw } from '../sample/sample-trip'
import { buildDoc } from '../shared/doc'
import { Store } from '../server/store'

const dir = process.env.TANDEM_DATA_DIR ?? 'data'
fs.mkdirSync(dir, { recursive: true })
const at = new Date().toISOString()
const doc = buildDoc('sample', '', sampleRaw(), at)
const store = new Store(path.join(dir, 'tandem.sqlite'))
store.putTrip('sample', doc.settings, doc.tabs, at)
store.close()
console.log('Seeded the sample trip')
