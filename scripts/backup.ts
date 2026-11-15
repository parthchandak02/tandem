// Nightly copy of the database to the Mac's internal disk, checked by reopening it. Keeps 30 days.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from '../server/sqlite'

const source = path.join(process.env.TANDEM_DATA_DIR ?? 'data', 'tandem.sqlite')
const dir = process.env.TANDEM_BACKUP_DIR ?? path.join(os.homedir(), 'Backups', 'tandem')
const keep = 30

fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
const target = path.join(dir, `tandem-${new Date().toISOString().slice(0, 10)}.sqlite`)
fs.rmSync(target, { force: true })

const db = new DatabaseSync(source, { readOnly: true })
db.prepare('VACUUM INTO ?').run(target)
const count = (d: DatabaseSync) => (d.prepare('SELECT COUNT(*) AS n FROM rows').get() as { n: number }).n
const expected = count(db)
db.close()

const copy = new DatabaseSync(target, { readOnly: true })
const found = count(copy)
copy.close()
if (found !== expected || found === 0) throw new Error(`backup check failed: ${found} rows, expected ${expected}`)
fs.chmodSync(target, 0o600)

const old = fs.readdirSync(dir).filter((f) => /^tandem-.*\.sqlite$/.test(f)).sort().slice(0, -keep)
for (const f of old) fs.rmSync(path.join(dir, f))
console.log(`${new Date().toISOString()} backed up ${found} rows to ${target}`)
