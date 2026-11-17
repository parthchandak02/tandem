import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Store } from '../server/store'
import { doc } from './helpers'

const dirs: string[] = []
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-seed-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  dirs.length = 0
})

function run(dataDir: string) {
  return execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed.ts'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, TANDEM_DATA_DIR: dataDir },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

describe('sample seed', () => {
  it('writes the sample trip into a new database', () => {
    const dataDir = temp()
    const out = run(dataDir)
    expect(out).toContain('Seeded the sample trip')
    const store = new Store(path.join(dataDir, 'tandem.sqlite'))
    const trips = store.listTrips()
    expect(trips.map((t) => t.id)).toEqual(['sample'])
    const loaded = store.getDoc('sample', '')
    expect(loaded?.settings.name).toContain('Sample')
    store.close()
  })

  it('replaces only the sample trip and leaves other trips alone', () => {
    const dataDir = temp()
    fs.mkdirSync(dataDir, { recursive: true })
    const store = new Store(path.join(dataDir, 'tandem.sqlite'))
    const trip = doc()
    store.putTrip('honeymoon', trip.settings, trip.tabs, '2027-01-05T10:00:00Z')
    store.close()

    run(dataDir)
    const after = new Store(path.join(dataDir, 'tandem.sqlite'))
    expect(after.listTrips().map((t) => t.id).sort()).toEqual(['honeymoon', 'sample'])
    after.close()
  })

  it('records the entrypoint and data folder', () => {
    const text = fs.readFileSync('AGENTS.md', 'utf8')
    expect(text).toContain('scripts/seed.ts')
    expect(text).toContain('npm run seed')
    expect(text).toContain('node --import tsx scripts/seed.ts')
    expect(text).toContain('TANDEM_DATA_DIR')
    expect(text).toContain('Seeded the sample trip')
  })
})
