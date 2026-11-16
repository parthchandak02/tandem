import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import config from '../vite.config'

describe('node sqlite warning', () => {
  it('loads the database modules without the Node 22 experimental warning', async () => {
    const heard: string[] = []
    const on = (warning: Error) => heard.push(warning.message)
    process.on('warning', on)
    try {
      await import('../server/store')
      await import('../server/oauth')
      await new Promise((resolve) => setImmediate(resolve))
      expect(heard.filter((message) => message.includes('SQLite is an experimental feature'))).toEqual([])
    } finally {
      process.off('warning', on)
    }
  })

  it('drops that warning and leaves every other warning in place', async () => {
    await import('../server/sqlite')
    const chunks: string[] = []
    const write = process.stderr.write.bind(process.stderr)
    process.stderr.write = ((chunk: string | Uint8Array) => {
      chunks.push(String(chunk))
      return true
    }) as typeof process.stderr.write
    try {
      process.emitWarning('SQLite is an experimental feature and might change at any time', 'ExperimentalWarning')
      process.emitWarning('ordinary notice', 'Warning')
      await new Promise((resolve) => setImmediate(resolve))
      const text = chunks.join('')
      expect(text).not.toContain('SQLite is an experimental feature')
      expect(text).toContain('ordinary notice')
    } finally {
      process.stderr.write = write
    }
  })

  it('keeps the raw node:sqlite import behind the filter', () => {
    for (const file of ['server/store.ts', 'server/oauth.ts', 'scripts/backup.ts']) {
      const text = fs.readFileSync(file, 'utf8')
      expect(text, file).not.toContain("from 'node:sqlite'")
      expect(text, file).toContain('/sqlite')
    }
    const gate = fs.readFileSync('server/sqlite.ts', 'utf8')
    expect(gate.indexOf("sqliteWarning.mjs")).toBeGreaterThanOrEqual(0)
    expect(gate.indexOf("sqliteWarning.mjs")).toBeLessThan(gate.indexOf("from 'node:sqlite'"))
    const e2e = fs.readFileSync('e2e/features.mjs', 'utf8')
    expect(e2e.indexOf('sqliteWarning.mjs')).toBeGreaterThanOrEqual(0)
    expect(e2e.indexOf('sqliteWarning.mjs')).toBeLessThan(e2e.indexOf("from 'node:sqlite'"))
  })
})

describe('build and test warnings', () => {
  it('sets the chunk limit above the maplibre bundle', () => {
    expect(config.build?.chunkSizeWarningLimit).toBe(1200)
  })

  it('chooses a fresh worker per test file', () => {
    expect(config.test?.isolate).toBe(true)
  })

  it('keeps strict return and override checks turned on in tsconfig', () => {
    const tsconfig = JSON.parse(fs.readFileSync('tsconfig.json', 'utf8'))
    expect(tsconfig.compilerOptions.noImplicitReturns).toBe(true)
    expect(tsconfig.compilerOptions.noImplicitOverride).toBe(true)
  })

  it('approves esbuild install scripts and keeps @hono/node-server patched', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
    expect(pkg.allowScripts?.esbuild).toBe(true)
    const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'))
    expect(lock.packages['node_modules/@hono/node-server'].version).toBe('2.1.8')
  })

  it('creates the earlier-build folder before serveStatic checks it', () => {
    for (const file of ['server/main.ts', 'server/view.ts']) {
      const text = fs.readFileSync(file, 'utf8')
      const made = text.search(/mkdirSync\(oldBuilds/)
      const served = text.search(/serveStatic\(\{ root: oldBuilds \}\)/)
      expect(made, file).toBeGreaterThanOrEqual(0)
      expect(served, file).toBeGreaterThan(made)
    }
  })

  it('drops a stale PLAYWRIGHT_BROWSERS_PATH before browser tests launch Chromium', () => {
    const script = fs.readFileSync('scripts/e2e.sh', 'utf8')
    expect(script).toContain('unset PLAYWRIGHT_BROWSERS_PATH')
    for (const file of ['e2e/maps.mjs', 'e2e/wide.mjs']) {
      const text = fs.readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/(?<![.\w])tandemMap\b/)
    }
  })
})
