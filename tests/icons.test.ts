import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const outputs = [
  'public/icon.svg',
  'public/apple-touch-icon.png',
  'public/icon-192.png',
  'public/icon-512.png',
  'public/favicon-32.png',
  'public/favicon.ico',
]

describe('app icons', () => {
  it('records the entrypoint and outputs', () => {
    const text = fs.readFileSync('AGENTS.md', 'utf8')
    expect(text).toContain('scripts/icons.mjs')
    expect(text).toContain('node scripts/icons.mjs')
    for (const file of outputs) expect(text).toContain(file)
  })

  it('lists every public path the script writes', () => {
    const script = fs.readFileSync('scripts/icons.mjs', 'utf8')
    expect(script).toContain("import { chromium } from 'playwright'")
    for (const file of outputs) expect(script).toContain(file)
  })

  it('keeps the committed icon files in the repo', () => {
    for (const file of outputs) {
      expect(fs.existsSync(file), file).toBe(true)
      expect(fs.statSync(file).size, file).toBeGreaterThan(0)
    }
  })
})
