import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import config from '../vite.config'
import { trip } from './helpers'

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

  it('turns off Rolldown plugin timing warnings for the PWA build', () => {
    expect(config.build?.rolldownOptions?.checks?.bundlerTimings).toBe(false)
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

  it('pins cross-spawn at 7.1.1, which closes every Windows command injection advisory', () => {
    const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'))
    const copies = Object.keys(lock.packages).filter((name) => name === 'node_modules/cross-spawn' || name.endsWith('/node_modules/cross-spawn'))
    expect(copies.map((name) => lock.packages[name].version)).toEqual(['7.1.1'])
  })

  it('pins semver at 6.3.2, which closes the range parsing denial of service', () => {
    const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'))
    const copies = Object.keys(lock.packages).filter((name) => name === 'node_modules/semver' || name.endsWith('/node_modules/semver'))
    expect(copies.map((name) => lock.packages[name].version)).toEqual(['6.3.2'])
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

  it('stops the browser test when the throwaway server never becomes healthy', () => {
    const script = fs.readFileSync('scripts/e2e.sh', 'utf8')
    expect(script).toContain('never became healthy')
    const health = script.indexOf('/api/health')
    const fail = script.indexOf('never became healthy')
    const run = script.indexOf('e2e/$1.mjs')
    expect(health).toBeGreaterThanOrEqual(0)
    expect(fail).toBeGreaterThan(health)
    expect(run).toBeGreaterThan(fail)
  })

  it('polls the trip document for a stay like sync', () => {
    const text = fs.readFileSync('e2e/cards.mjs', 'utf8')
    const like = text.indexOf("getByRole('button', { name: /^Like / })")
    const votes = text.indexOf("r.Votes === 'Alex'", like)
    const poll = text.indexOf('for (let i = 0; i < 20 && !liked; i++)', like)
    expect(like).toBeGreaterThanOrEqual(0)
    expect(votes).toBeGreaterThan(like)
    expect(poll).toBeGreaterThan(like)
    expect(poll).toBeLessThan(votes)
    expect(text.slice(like, votes)).not.toMatch(/waitForTimeout\(500\)\s*\n\s*d = await doc\(\)/)
  })
})

describe('node localStorage warning', () => {
  it('renders SSR views and reads client preferences without the Node localStorage warning', async () => {
    const heard: string[] = []
    const on = (warning: Error) => heard.push(warning.message)
    process.on('warning', on)
    try {
      const { BookFlow } = await import('../web/components/BookFlow')
      const { Money } = await import('../web/screens/Money')
      const { getTheme } = await import('../web/lib/theme')
      const { cardStyle, recentSearches } = await import('../web/lib/prefs')
      const t = trip()
      const now = Date.parse('2027-03-01T18:00:00Z')
      renderToStaticMarkup(
        createElement(BookFlow, {
          trip: t,
          who: 'Alex',
          now,
          actions: { onClaim: () => {}, onBooked: () => {}, onUnbook: () => {}, onBookBy: () => {}, onRemove: () => {}, onDoc: () => {}, onAddDoc: () => {} },
          onClose: () => {},
        }),
      )
      renderToStaticMarkup(
        createElement(Money, {
          trip: t,
          now,
          onLog: () => {},
          onDelete: () => {},
          onOpen: () => {},
        }),
      )
      expect(getTheme()).toBe('auto')
      expect(cardStyle()).toBe('compact')
      expect(recentSearches()).toEqual([])
      await new Promise((resolve) => setImmediate(resolve))
      expect(heard.filter((message) => message.includes('localStorage'))).toEqual([])
    } finally {
      process.off('warning', on)
    }
  })

  it('returns null on the server or when storage is blocked, and returns window.localStorage in the browser', async () => {
    const { browserStorage } = await import('../web/lib/storage')
    expect(browserStorage()).toBeNull()

    const fake = { getItem: () => null } as unknown as Storage
    vi.stubGlobal('window', { localStorage: fake })
    try {
      expect(browserStorage()).toBe(fake)
    } finally {
      vi.unstubAllGlobals()
    }

    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('blocked')
      },
    })
    try {
      expect(browserStorage()).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps localStorage access behind web/lib/storage.ts', () => {
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const full = path.join(dir, e.name)
        return e.isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(e.name) ? [full] : []
      })
    for (const file of walk('web')) {
      if (file === path.join('web', 'lib', 'storage.ts')) continue
      const text = fs.readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/\blocalStorage\./)
    }
  })
})
