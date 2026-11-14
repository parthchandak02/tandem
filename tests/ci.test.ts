import fs from 'node:fs'
import { describe, expect, test } from 'vitest'

const ci = fs.readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

describe('CI workflow', () => {
  test('runs on pull requests and pushes', () => {
    expect(ci).toMatch(/^on:\n(.*\n)*?\s+push:/m)
    expect(ci).toMatch(/^\s+pull_request:/m)
    expect(ci).toContain('runs-on: ubuntu-latest')
  })

  test('pins every action to a full commit SHA', () => {
    const uses = [...ci.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1])
    expect(uses.length).toBeGreaterThan(0)
    for (const u of uses) expect(u).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/)
  })

  test('uses the repo Node version and npm lockfile', () => {
    expect(ci).toContain('node-version-file: .nvmrc')
    expect(ci).toContain('npm ci')
  })

  test('runs the tests and the build, which type checks', () => {
    expect(ci).toContain('npm test')
    expect(ci).toContain('npm run build')
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    expect(pkg.scripts.build).toContain('tsc --noEmit')
  })

  test('has no secrets or deploy steps', () => {
    expect(ci).not.toMatch(/secrets\./)
    expect(ci).not.toMatch(/deploy/i)
  })
})
