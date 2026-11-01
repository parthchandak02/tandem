// Loads a trip file into the database, replacing that trip.
//   npx tsx scripts/import-trip.ts <trip.json> <tripId> [--drop-sample]
import fs from 'node:fs'
import path from 'node:path'
import type { Row } from '../shared/doc'
import { DATA_TABS, type DataTab } from '../shared/format'
import { computeBudget } from '../shared/budget'
import { parseTrip } from '../shared/trip'
import { validate } from '../shared/validate'
import { Store } from '../server/store'

const [file, tripId] = process.argv.slice(2)
if (!file || !tripId) throw new Error('usage: import-trip.ts <trip.json> <tripId>')
const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
const cell = (v: unknown) => (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? ''))
const settings = Object.fromEntries((raw.Trip as [string, unknown][]).map(([k, v]) => [k.toLowerCase(), cell(v)]))
const tabs = Object.fromEntries(
  DATA_TABS.map((t) => [t, ((raw[t] ?? []) as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v)])) as Row)]),
) as Record<DataTab, Row[]>

const dir = process.env.TANDEM_DATA_DIR ?? 'data'
fs.mkdirSync(dir, { recursive: true })
const at = new Date().toISOString()
const store = new Store(path.join(dir, 'tandem.sqlite'))
store.putTrip(tripId, settings, tabs, at)
if (process.argv.includes('--drop-sample')) store.deleteTrip('sample')
const trip = parseTrip(store.getDoc(tripId, at)!)
const b = computeBudget(trip)
const problems = validate(trip, at.slice(0, 10))
console.log(`${trip.name}: ${trip.days.length} days, ${trip.items.length} items, ${trip.bookings.length} bookings`)
console.log(`Budget ${b.total.local} ${trip.localCurrency} / ${b.total.home} ${trip.homeCurrency}`)
for (const p of problems) console.log(`  ${p.level.padEnd(8)}${p.rule.padEnd(15)}${p.message.slice(0, 90)}`)
store.close()
