import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from '../server/sqlite'
import { Store } from '../server/store'
import { doc } from './helpers'

const dirs: string[] = []
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-backup-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  dirs.length = 0
})

function seed(dataDir: string) {
  fs.mkdirSync(dataDir, { recursive: true })
  const store = new Store(path.join(dataDir, 'tandem.sqlite'))
  const trip = doc()
  store.putTrip('sample', trip.settings, trip.tabs, '2027-01-05T10:00:00Z')
  store.close()
}

function run(dataDir: string, backupDir: string) {
  return execFileSync(process.execPath, ['--import', 'tsx', 'scripts/backup.ts'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, TANDEM_DATA_DIR: dataDir, TANDEM_BACKUP_DIR: backupDir },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function rows(file: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  const found = (db.prepare('SELECT COUNT(*) AS n FROM rows').get() as { n: number }).n
  db.close()
  return found
}

describe('database backup', () => {
  it('copies the database, checks the row count, and keeps the file private', () => {
    const dataDir = temp()
    const backupDir = temp()
    seed(dataDir)
    const expected = rows(path.join(dataDir, 'tandem.sqlite'))
    expect(expected).toBeGreaterThan(0)

    const out = run(dataDir, backupDir)
    const day = out.match(/tandem-(\d{4}-\d{2}-\d{2})\.sqlite/)?.[1]
    expect(day).toBeTruthy()
    const target = path.join(backupDir, `tandem-${day}.sqlite`)
    expect(out).toContain(`backed up ${expected} rows`)
    expect(out).toContain(target)
    expect(fs.statSync(target).mode & 0o777).toBe(0o600)
    expect(rows(target)).toBe(expected)
    expect(fs.readdirSync(backupDir).filter((name) => name.endsWith('.sqlite'))).toEqual([`tandem-${day}.sqlite`])
  })

  it('drops copies past the newest 30 names', () => {
    const dataDir = temp()
    const backupDir = temp()
    seed(dataDir)
    for (let n = 1; n <= 30; n++) {
      fs.writeFileSync(path.join(backupDir, `tandem-1999-01-${String(n).padStart(2, '0')}.sqlite`), '')
    }
    const out = run(dataDir, backupDir)
    const day = out.match(/tandem-(\d{4}-\d{2}-\d{2})\.sqlite/)?.[1]
    const kept = fs.readdirSync(backupDir).filter((name) => /^tandem-.*\.sqlite$/.test(name)).sort()
    expect(kept).toHaveLength(30)
    expect(kept).not.toContain('tandem-1999-01-01.sqlite')
    expect(kept).toContain('tandem-1999-01-02.sqlite')
    expect(kept).toContain(`tandem-${day}.sqlite`)
  })

  it('stops when the database has no rows', () => {
    const dataDir = temp()
    const backupDir = temp()
    fs.mkdirSync(dataDir, { recursive: true })
    const store = new Store(path.join(dataDir, 'tandem.sqlite'))
    store.close()
    try {
      run(dataDir, backupDir)
      expect.fail('backup should have stopped')
    } catch (error) {
      const failed = error as { status?: number | null; stderr?: string }
      expect(failed.status).not.toBe(0)
      expect(String(failed.stderr)).toContain('backup check failed: 0 rows')
    }
  })

  it('records the entrypoint and both folders', () => {
    const text = fs.readFileSync('AGENTS.md', 'utf8')
    expect(text).toContain('scripts/backup.ts')
    expect(text).toContain('node --import tsx scripts/backup.ts')
    expect(text).toContain('TANDEM_DATA_DIR')
    expect(text).toContain('TANDEM_BACKUP_DIR')
    expect(text).toContain('backup check failed')
  })
})
