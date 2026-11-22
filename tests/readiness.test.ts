import { describe, expect, it } from 'vitest'
import { otherPhoneReadiness, phoneReadiness, type ReadinessInput } from '../web/lib/readiness'

const now = Date.parse('2027-01-10T12:00:00Z')

const allReady: ReadinessInput = {
  standalone: true,
  synced: '2027-01-10T11:45:00Z',
  now,
  map: { saved: true, persisted: true, bytes: 180_000_000, supported: true },
  push: 'on',
  queued: 0,
  files: 0,
  filesSaved: 0,
}

describe('phoneReadiness', () => {
  it('marks every row ok when the phone is fully ready', () => {
    const rows = phoneReadiness(allReady)
    expect(rows.map((r) => [r.key, r.status])).toEqual([
      ['home', 'ok'],
      ['trip', 'ok'],
      ['map', 'ok'],
      ['alerts', 'ok'],
      ['outbox', 'ok'],
    ])
    expect(rows.find((r) => r.key === 'trip')?.detail).toBe('Synced 15 min ago')
    expect(rows.find((r) => r.key === 'map')?.detail).toBe('Saved, 180 MB')
    expect(rows.every((r) => r.action === undefined)).toBe(true)
  })

  it('marks added to Home Screen as fix with an explanation and no action button when not standalone', () => {
    const row = phoneReadiness({ ...allReady, standalone: false }).find((r) => r.key === 'home')!
    expect(row.status).toBe('fix')
    expect(row.detail).toContain('Add to Home Screen')
    expect(row.action).toBeUndefined()
  })

  it('marks trip saved on this phone as fix when not synced yet or invalid', () => {
    for (const synced of [null, '', 'not-a-date']) {
      const row = phoneReadiness({ ...allReady, synced }).find((r) => r.key === 'trip')!
      expect(row.status).toBe('fix')
      expect(row.detail).toBe('Not synced yet')
    }
  })

  it('marks offline map saved as fix with the map action when not saved', () => {
    for (const map of [{ saved: false, persisted: false, bytes: 0, supported: true }, null]) {
      const row = phoneReadiness({ ...allReady, map }).find((r) => r.key === 'map')!
      expect(row.status).toBe('fix')
      expect(row.action).toBe('map')
      expect(row.actionLabel).toBe('Save map')
    }
  })

  it('marks alerts on as fix with the alerts action when notifications are off or blocked', () => {
    for (const push of ['off', 'blocked', 'needs-home-screen', 'unsupported', null] as const) {
      const row = phoneReadiness({ ...allReady, push }).find((r) => r.key === 'alerts')!
      expect(row.status).toBe('fix')
      expect(row.action).toBe('alerts')
      expect(row.actionLabel).toBe('Alerts')
    }
    expect(phoneReadiness({ ...allReady, push: 'blocked' }).find((r) => r.key === 'alerts')?.detail).toContain('Settings')
    expect(phoneReadiness({ ...allReady, push: 'needs-home-screen' }).find((r) => r.key === 'alerts')?.detail).toContain('Home Screen')
  })

  it('marks nothing waiting to sync as fix when the outbox has edits waiting', () => {
    const row = phoneReadiness({ ...allReady, queued: 3 }).find((r) => r.key === 'outbox')!
    expect(row.status).toBe('fix')
    expect(row.label).toBe('3 waiting to sync')
  })

  it('shows no files row when the trip has no uploaded files', () => {
    expect(phoneReadiness(allReady).some((r) => r.key === 'files')).toBe(false)
  })

  it('marks files saved on this phone as ok when every file is cached', () => {
    const row = phoneReadiness({ ...allReady, files: 12, filesSaved: 12 }).find((r) => r.key === 'files')!
    expect(row).toMatchObject({ label: 'Files saved on this phone', detail: '12 of 12', status: 'ok' })
    expect(row.action).toBeUndefined()
  })

  it('marks files as fix with the save files action when some are not cached', () => {
    const row = phoneReadiness({ ...allReady, files: 12, filesSaved: 9 }).find((r) => r.key === 'files')!
    expect(row).toMatchObject({ label: 'Save files', detail: '9 of 12 saved', status: 'fix', action: 'files', actionLabel: 'Save files' })
  })
})

describe('otherPhoneReadiness', () => {
  it('says Not seen yet when never seen or older than 3 days', () => {
    expect(otherPhoneReadiness('Richa', null, now)).toEqual({ state: 'missing', line: "Richa's phone: Not seen yet", checked: '', fixes: [] })
    expect(otherPhoneReadiness('Richa', {
      who: 'Richa',
      at: '2027-01-07T11:59:59Z',
      rows: [{ key: 'map', status: 'fix', detail: 'Towns and main roads only' }],
    }, now)).toEqual({ state: 'missing', line: "Richa's phone: Not seen yet", checked: '', fixes: [] })
  })

  it('shows ready and check age when every row is ok within 3 days', () => {
    expect(otherPhoneReadiness('Richa', {
      who: 'Richa',
      at: '2027-01-07T12:00:00Z',
      rows: [
        { key: 'home', status: 'ok', detail: 'Opened from Home Screen' },
        { key: 'map', status: 'ok', detail: 'Saved, 180 MB' },
      ],
    }, now)).toEqual({ state: 'ready', line: "Richa's phone: ready", checked: 'checked 3 days ago', fixes: [] })
  })

  it('counts and lists only rows that need fixing with no action buttons', () => {
    expect(otherPhoneReadiness('Richa', {
      who: 'Richa',
      at: '2027-01-10T11:45:00Z',
      rows: [
        { key: 'home', status: 'ok', detail: 'Opened from Home Screen' },
        { key: 'map', status: 'fix', detail: 'Towns and main roads only' },
        { key: 'alerts', status: 'fix', label: 'Turn on alerts', detail: 'Off on this phone' },
      ],
    }, now)).toEqual({
      state: 'fix',
      line: "Richa's phone: 2 to fix",
      checked: 'checked 15 min ago',
      fixes: [
        { key: 'map', label: 'Save the offline map', detail: 'Towns and main roads only' },
        { key: 'alerts', label: 'Turn on alerts', detail: 'Off on this phone' },
      ],
    })
  })
})

