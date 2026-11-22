import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('deploy script', () => {
  it('points agents at the deploy runner', () => {
    expect(fs.readFileSync('AGENTS.md', 'utf8')).toContain('deploy@tandem')
  })

  it('has valid POSIX shell syntax', () => {
    expect(() => execFileSync('sh', ['-n', 'scripts/deploy.sh'], { encoding: 'utf8' })).not.toThrow()
  })

  it('wires npm run deploy and keeps the deploy steps in order', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts?: Record<string, string> }
    expect(pkg.scripts?.deploy).toBe('sh scripts/deploy.sh')

    const script = fs.readFileSync('scripts/deploy.sh', 'utf8')
    const nodeCheck = script.indexOf('a>22||(a===22&&b>=5)')
    const testStep = script.indexOf('npm test')
    const keepAssets = script.indexOf('data/old-builds/assets')
    const buildStep = script.indexOf('npm run build')
    const pruneAssets = script.indexOf('-mtime +30 -delete')
    const restartStep = script.indexOf('systemctl restart tandem-server')
    const healthStep = script.indexOf('127.0.0.1:8793/api/health')

    expect(nodeCheck).toBeGreaterThan(-1)
    expect(testStep).toBeGreaterThan(nodeCheck)
    expect(keepAssets).toBeGreaterThan(testStep)
    expect(buildStep).toBeGreaterThan(keepAssets)
    expect(pruneAssets).toBeGreaterThan(buildStep)
    expect(restartStep).toBeGreaterThan(pruneAssets)
    expect(healthStep).toBeGreaterThan(restartStep)
    expect(script).toContain('com.parth.tandem-server')
    expect(script).toContain('server did not come back')
  })
})
