import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Store } from '../server/store'

const dirs: string[] = []
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-import-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  dirs.length = 0
})

const tripJson = {
  Trip: [
    ['Name', 'Import Demo'],
    ['Travellers', 'Alex, Sam'],
    ['Start date', '2027-04-10'],
    ['End date', '2027-04-12'],
    ['Home currency', 'USD'],
    ['Local currency', 'JPY'],
    ['FX rate', '0.007'],
    ['Time zone', 'Asia/Tokyo'],
    ['Format version', '1'],
  ],
  Days: [
    { ID: 'dy-0001', Day: 'Day 1', Date: '2027-04-10', Title: 'Arrive' },
    { ID: 'dy-0002', Day: 'Day 2', Date: '2027-04-11', Title: 'Explore' },
    { ID: 'dy-0003', Day: 'Day 3', Date: '2027-04-12', Title: 'Home' },
  ],
  Bookings: [{ ID: 'bk-0001', What: 'Hotel', Booked: false, 'Cost total': '10000', Currency: 'JPY' }],
}

function writeTrip(dir: string) {
  const file = path.join(dir, 'trip.json')
  fs.writeFileSync(file, JSON.stringify(tripJson))
  return file
}

function run(dataDir: string, args: string[]) {
  return execFileSync(process.execPath, ['--import', 'tsx', 'scripts/import-trip.ts', ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, TANDEM_DATA_DIR: dataDir },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

describe('trip import', () => {
  it('writes the named trip into a new database', () => {
    const dataDir = temp()
    const file = writeTrip(dataDir)
    const out = run(dataDir, [file, 'demo'])
    expect(out).toContain('Import Demo: 3 days, 0 items, 1 bookings')
    expect(out).toContain('Budget 10000 JPY / 70 USD')
    const store = new Store(path.join(dataDir, 'tandem.sqlite'))
    expect(store.listTrips().map((t) => t.id)).toEqual(['demo'])
    const loaded = store.getDoc('demo', '')
    expect(loaded?.settings.name).toBe('Import Demo')
    expect(loaded?.tabs.Days).toHaveLength(3)
    expect(loaded?.tabs.Bookings[0]?.Booked).toBe('FALSE')
    store.close()
  })

  it('replaces the trip id and can drop the sample trip', () => {
    const dataDir = temp()
    fs.mkdirSync(dataDir, { recursive: true })
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed.ts'], {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, TANDEM_DATA_DIR: dataDir },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const file = writeTrip(dataDir)
    run(dataDir, [file, 'demo', '--drop-sample'])
    const store = new Store(path.join(dataDir, 'tandem.sqlite'))
    expect(store.listTrips().map((t) => t.id)).toEqual(['demo'])
    store.close()
  })

  it('stops when the trip file or id is missing', () => {
    const dataDir = temp()
    try {
      run(dataDir, [])
      expect.fail('import should have stopped')
    } catch (error) {
      const failed = error as { status?: number | null; stderr?: string }
      expect(failed.status).not.toBe(0)
      expect(String(failed.stderr)).toContain('usage: import-trip.ts <trip.json> <tripId>')
    }
  })

  it('records the entrypoint and data folder', () => {
    const text = fs.readFileSync('AGENTS.md', 'utf8')
    expect(text).toContain('scripts/import-trip.ts')
    expect(text).toContain('node --import tsx scripts/import-trip.ts')
    expect(text).toContain('TANDEM_DATA_DIR')
    expect(text).toContain('--drop-sample')
    expect(text).toContain('usage: import-trip.ts <trip.json> <tripId>')
  })
})
