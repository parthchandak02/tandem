import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { otherVersion } from '../web/lib/useUpdate'

const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))

describe('otherVersion', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('__BUILT__', '2026-12-25 05:12')
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('says nothing while the page is up to date', async () => {
    answer('{"built":"2026-12-25 05:12"}')
    expect(await otherVersion()).toBeNull()
  })

  it('names a different version once, so a reload cannot loop', async () => {
    answer('{"built":"2026-12-26 09:00"}')
    expect(await otherVersion()).toBe('2026-12-26 09:00')
    expect(await otherVersion()).toBeNull()
    answer('{"built":"2026-12-27 09:00"}')
    expect(await otherVersion()).toBe('2026-12-27 09:00')
  })

  it('stays quiet with no signal, no file or a page in its place', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await otherVersion()).toBeNull()
    answer('{"error":"not found"}', 404)
    expect(await otherVersion()).toBeNull()
    answer('<!doctype html>')
    expect(await otherVersion()).toBeNull()
  })
})
