import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const namedChecks = [
  'features',
  'cards',
  'trip',
  'offline',
  'search',
  'optional',
  'view',
  'tripmode',
  'expanded',
  'wear',
  'nightline',
  'topbar',
  'daystrip',
  'daycard',
  'nightlink',
]

describe('browser e2e', () => {
  it('records the entrypoint, ports, and named checks', () => {
    const text = fs.readFileSync('AGENTS.md', 'utf8')
    expect(text).toContain('scripts/e2e.sh')
    expect(text).toContain('sh scripts/e2e.sh <name>')
    expect(text).toContain('E2E_PORT')
    expect(text).toContain('E2E_VIEW_PORT')
    expect(text).toContain('E2E_CONNECTOR_PORT')
    expect(text).toContain('8896')
    expect(text).toContain('8897')
    expect(text).toContain('8898')
    expect(text).toContain('local/shots/')
    expect(text).toContain('Throwaway server on port')
    for (const name of namedChecks) expect(text).toContain(name)
  })

  it('seeds a throwaway folder, waits for health, then runs e2e/$1.mjs', () => {
    const script = fs.readFileSync('scripts/e2e.sh', 'utf8')
    expect(script).toContain('Usage: sh scripts/e2e.sh cards')
    expect(script).toContain('E2E_PORT')
    expect(script).toContain('E2E_VIEW_PORT')
    expect(script).toContain('E2E_CONNECTOR_PORT')
    expect(script).toContain('scripts/seed.ts')
    expect(script).toContain('/api/health')
    expect(script).toContain('never became healthy')
    expect(script).toContain('e2e/$1.mjs')
    expect(script).toContain('unset PLAYWRIGHT_BROWSERS_PATH')
    const seed = script.indexOf('scripts/seed.ts')
    const health = script.indexOf('/api/health')
    const run = script.indexOf('e2e/$1.mjs')
    expect(health).toBeGreaterThan(seed)
    expect(run).toBeGreaterThan(health)
  })

  it('keeps each named check file under e2e/', () => {
    for (const name of namedChecks) {
      const file = `e2e/${name}.mjs`
      expect(fs.existsSync(file), file).toBe(true)
    }
    expect(fs.existsSync('e2e/looks.mjs')).toBe(true)
  })
})
