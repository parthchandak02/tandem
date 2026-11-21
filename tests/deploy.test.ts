import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('deploy script', () => {
  it('records the entrypoints, old-build folder, service, and health check', () => {
    const text = fs.readFileSync('AGENTS.md', 'utf8')
    expect(text).toContain('scripts/deploy.sh')
    expect(text).toContain('sh scripts/deploy.sh')
    expect(text).toContain('npm run deploy')
    expect(text).toContain('data/old-builds/assets')
    expect(text).toContain('tandem-server')
    expect(text).toContain('127.0.0.1:8793/api/health')
    expect(text).toContain('server did not come back')
  })

  it('tests, saves old assets, builds, restarts the service, and checks health in order', () => {
    const script = fs.readFileSync('scripts/deploy.sh', 'utf8')
    expect(script).toContain('Tandem needs Node 22.5 or newer')
    expect(script).toContain('npm test')
    expect(script).toContain('data/old-builds/assets')
    expect(script).toContain('npm run build')
    expect(script).toContain('-mtime +30 -delete')
    expect(script).toContain('tandem-server')
    expect(script).toContain('127.0.0.1:8793/api/health')
    expect(script).toContain('server did not come back')
    const testStep = script.indexOf('npm test')
    const saveAssets = script.indexOf('cp -pn dist/assets/* data/old-builds/assets/')
    const buildStep = script.indexOf('npm run build')
    const restartStep = script.indexOf('restart tandem-server')
    const healthStep = script.indexOf('127.0.0.1:8793/api/health')
    expect(saveAssets).toBeGreaterThan(testStep)
    expect(buildStep).toBeGreaterThan(saveAssets)
    expect(restartStep).toBeGreaterThan(buildStep)
    expect(healthStep).toBeGreaterThan(restartStep)
  })
})
