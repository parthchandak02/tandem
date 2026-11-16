// The map on a phone with no signal: a saved file, then the server, then the small overview
// that ships in the app. The choice is made once, because tile offsets belong to one file.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const NAME = 'south-island.pmtiles'
const prefs = new Map<string, string>()

vi.mock('../web/lib/db', () => ({
  getPref: async (key: string) => prefs.get(key) ?? null,
  setPref: async (key: string, value: string) => {
    prefs.set(key, value)
  },
}))

const asBytes = (data: ArrayBuffer) => [...new Uint8Array(data)]

function savedFile(bytes: Uint8Array) {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return new File([copy], NAME)
}

function installPhone(opts: { file?: File; missing?: boolean; persisted?: boolean; worker?: boolean }) {
  const file = opts.file
  vi.stubGlobal('window', opts.worker === false ? {} : { Worker: class Worker {} })
  vi.stubGlobal('navigator', {
    storage: {
      ...(opts.persisted === undefined ? {} : { persisted: async () => opts.persisted }),
      getDirectory: async () => ({
        getFileHandle: async (name: string) => {
          if (opts.missing || name !== NAME || !file) throw new Error('not found')
          return { getFile: async () => file }
        },
      }),
    },
  })
}

async function loadMap() {
  vi.resetModules()
  return import('../web/lib/offlineMap')
}

beforeEach(() => {
  prefs.clear()
  vi.unstubAllGlobals()
})

describe('which map file the phone reads', () => {
  it('uses the saved file and does not ask the server', async () => {
    const raw = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80])
    prefs.set('mapSaved', String(raw.byteLength))
    installPhone({ file: savedFile(raw), persisted: true })
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url))
      throw new Error('offline')
    })
    const { mapState, mapSource, tiles } = await loadMap()
    await expect(mapState()).resolves.toEqual({ saved: true, persisted: true, bytes: 8, supported: true })
    expect(await mapSource()).toBe('saved')
    expect(asBytes((await tiles.getBytes(2, 3)).data)).toEqual([30, 40, 50])
    expect(calls).toEqual([])
  })

  it('still reads a saved file when the phone cannot promise to keep storage', async () => {
    const raw = new Uint8Array([1, 2, 3, 4])
    prefs.set('mapSaved', '4')
    installPhone({ file: savedFile(raw) })
    const { mapState } = await loadMap()
    await expect(mapState()).resolves.toMatchObject({ saved: true, persisted: false, bytes: 4 })
  })

  it('ignores a saved file whose size does not match, so a half download is not drawn', async () => {
    prefs.set('mapSaved', '999')
    installPhone({ file: savedFile(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), persisted: true })
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('range') ?? ''
      const match = /bytes=(\d+)-(\d+)/.exec(range)
      const length = match ? Number(match[2]) - Number(match[1]) + 1 : 0
      return new Response(new Uint8Array(length).fill(9), { status: 206, headers: { 'content-length': String(length) } })
    })
    const { mapState, mapSource, tiles } = await loadMap()
    await expect(mapState()).resolves.toMatchObject({ saved: false, bytes: 0, persisted: true })
    expect(await mapSource()).toBe('server')
    expect(asBytes((await tiles.getBytes(0, 4)).data)).toEqual([9, 9, 9, 9])
  })

  it('uses the small overview when nothing is saved and the server is out of reach', async () => {
    const overview = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
    installPhone({ missing: true })
    let overviewFetches = 0
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).includes('overview')) {
        overviewFetches++
        return new Response(overview)
      }
      throw new Error('offline')
    })
    const { mapSource, tiles } = await loadMap()
    expect(await mapSource()).toBe('basic')
    expect(asBytes((await tiles.getBytes(1, 2)).data)).toEqual([2, 3])
    expect(asBytes((await tiles.getBytes(0, 2)).data)).toEqual([1, 2])
    // The probe fails once. The overview is fetched once and kept.
    expect(overviewFetches).toBe(1)
  })

  it('keeps the first choice for the session, even if the server comes back', async () => {
    installPhone({ missing: true })
    let online = false
    let probes = 0
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).includes('overview')) return new Response(new Uint8Array([9, 9, 9, 9]))
      probes++
      if (!online) throw new Error('offline')
      return new Response(new Uint8Array(16), { status: 206, headers: { 'content-length': '16' } })
    })
    const { mapSource, tiles } = await loadMap()
    expect(await mapSource()).toBe('basic')
    online = true
    expect(await mapSource()).toBe('basic')
    expect(probes).toBe(1)
    expect(asBytes((await tiles.getBytes(0, 2)).data)).toEqual([9, 9])
  })

  it('stays on the server copy when the link drops later', async () => {
    installPhone({ missing: true })
    let tilesFail = false
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('range') ?? ''
      if (tilesFail && range !== 'bytes=0-1023') throw new Error('offline')
      const match = /bytes=(\d+)-(\d+)/.exec(range)
      const length = match ? Number(match[2]) - Number(match[1]) + 1 : 0
      return new Response(new Uint8Array(length), { status: 206, headers: { 'content-length': String(length) } })
    })
    const { mapSource, tiles } = await loadMap()
    expect(await mapSource()).toBe('server')
    tilesFail = true
    await expect(tiles.getBytes(10, 4)).rejects.toThrow('offline')
    expect(await mapSource()).toBe('server')
  })

  it('reports that this phone cannot save a map when there is no worker', async () => {
    installPhone({ worker: false })
    vi.stubGlobal('navigator', {
      storage: { getDirectory: async () => { throw new Error('should not be asked') } },
    })
    const { mapState } = await loadMap()
    await expect(mapState()).resolves.toEqual({ saved: false, persisted: false, bytes: 0, supported: false })
  })

  it('treats a missing file as not saved', async () => {
    prefs.set('mapSaved', '8')
    installPhone({ missing: true, persisted: false })
    const { mapState } = await loadMap()
    await expect(mapState()).resolves.toMatchObject({ saved: false, bytes: 0, supported: true })
  })

  it('remembers the saved size once the download finishes', async () => {
    const raw = new Uint8Array([4, 5, 6, 7])
    installPhone({ file: savedFile(raw), persisted: true })
    const box = stubWorker()
    const { saveMap } = await loadMap()
    const progress: number[] = []
    const pending = saveMap((share) => progress.push(share))
    const started = box.current
    if (!started) throw new Error('download did not start')
    expect(started.posted).toEqual({ url: '/maps/south-island.pmtiles', name: NAME })
    started.onmessage?.({ data: { at: 2, total: 4 } })
    expect(progress).toEqual([0.5])
    started.onmessage?.({ data: { done: true, size: raw.byteLength } })
    await expect(pending).resolves.toMatchObject({ saved: true, bytes: 4, persisted: true })
    expect(prefs.get('mapSaved')).toBe('4')
    expect(started.terminated).toBe(true)
  })

  it('does not remember a size when the download fails', async () => {
    installPhone({ missing: true })
    const box = stubWorker()
    const { saveMap } = await loadMap()
    const pending = saveMap(() => {})
    const started = box.current
    if (!started) throw new Error('download did not start')
    started.onmessage?.({ data: { error: 'Password needed' } })
    await expect(pending).rejects.toThrow('Password needed')
    expect(prefs.has('mapSaved')).toBe(false)
    expect(started.terminated).toBe(true)

    const again = saveMap(() => {})
    const failed = box.current
    if (!failed) throw new Error('download did not start')
    failed.onerror?.()
    await expect(again).rejects.toThrow('Save failed')
  })
})

interface FakeWorker {
  onmessage: ((ev: { data: { at?: number; total?: number; done?: boolean; size?: number; error?: string } }) => void) | null
  onerror: (() => void) | null
  terminated: boolean
  posted: unknown
}

function stubWorker() {
  const box: { current: FakeWorker | null } = { current: null }
  vi.stubGlobal('Worker', class {
    onmessage: FakeWorker['onmessage'] = null
    onerror: FakeWorker['onerror'] = null
    terminated = false
    posted: unknown = null
    constructor() {
      box.current = this
    }
    postMessage(msg: unknown) {
      this.posted = msg
    }
    terminate() {
      this.terminated = true
    }
  })
  return box
}

/** The download worker, run in this process with a stand-in for the phone's private file. */
class SyncFile {
  bytes: Uint8Array
  writes = 0
  truncations: number[] = []
  closed = false
  constructor(initial?: Uint8Array) {
    this.bytes = initial ? new Uint8Array(initial) : new Uint8Array(0)
  }
  getSize() {
    return this.bytes.byteLength
  }
  truncate(size: number) {
    const next = new Uint8Array(size)
    next.set(this.bytes.subarray(0, Math.min(size, this.bytes.byteLength)))
    this.bytes = next
    this.truncations.push(size)
  }
  write(data: Uint8Array, options: { at: number }) {
    this.writes++
    const end = options.at + data.byteLength
    if (end > this.bytes.byteLength) {
      const next = new Uint8Array(end)
      next.set(this.bytes)
      this.bytes = next
    }
    this.bytes.set(data, options.at)
    return data.byteLength
  }
  flush() {}
  close() {
    this.closed = true
  }
}

interface WorkerScope {
  onmessage: ((event: { data: { url: string; name: string } }) => Promise<void>) | null
  postMessage: (message: Record<string, unknown>) => void
}

function streamOf(chunks: Uint8Array[]) {
  let i = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++])
      else controller.close()
    },
  })
}

async function loadSaver() {
  vi.resetModules()
  // The saver is a worker script. Importing it registers onmessage.
  // @ts-expect-error the worker file has no exports
  await import('../web/lib/mapSaver.worker')
}

async function runSaver(file: SyncFile, fetchImpl: typeof fetch) {
  const messages: Record<string, unknown>[] = []
  const scope: WorkerScope = {
    onmessage: null,
    postMessage: (message) => {
      messages.push(message)
    },
  }
  vi.stubGlobal('self', scope)
  vi.stubGlobal('navigator', {
    storage: {
      getDirectory: async () => ({
        getFileHandle: async () => ({ createSyncAccessHandle: async () => file }),
      }),
    },
  })
  vi.stubGlobal('fetch', fetchImpl)
  await loadSaver()
  expect(scope.onmessage).toEqual(expect.any(Function))
  await scope.onmessage!({ data: { url: '/maps/south-island.pmtiles', name: NAME } })
  return { messages, file }
}

describe('saving the map file', () => {
  it('starts a new download from the beginning', async () => {
    const seen: { range: string | null }[] = []
    const { messages, file } = await runSaver(new SyncFile(), async (_url, init) => {
      seen.push({ range: new Headers(init?.headers).get('range') })
      return new Response(streamOf([new Uint8Array([1, 2]), new Uint8Array([3])]), {
        status: 200,
        headers: { 'content-length': '3' },
      })
    })
    expect(seen).toEqual([{ range: null }])
    expect([...file.bytes]).toEqual([1, 2, 3])
    expect(messages).toEqual([{ done: true, size: 3 }])
    expect(file.closed).toBe(true)
  })

  it('resumes a download from the bytes already on the phone', async () => {
    const seen: { range: string | null }[] = []
    const { messages, file } = await runSaver(new SyncFile(new Uint8Array([1, 2, 3, 4])), async (_url, init) => {
      seen.push({ range: new Headers(init?.headers).get('range') })
      return new Response(streamOf([new Uint8Array([5, 6])]), {
        status: 206,
        headers: { 'content-length': '2' },
      })
    })
    expect(seen).toEqual([{ range: 'bytes=4-' }])
    expect(file.truncations).toEqual([])
    expect([...file.bytes]).toEqual([1, 2, 3, 4, 5, 6])
    expect(messages).toEqual([{ done: true, size: 6 }])
  })

  it('starts over when the server sends the whole file instead of a range', async () => {
    const { file } = await runSaver(new SyncFile(new Uint8Array([1, 2, 3, 4])), async () =>
      new Response(streamOf([new Uint8Array([9, 9])]), { status: 200, headers: { 'content-length': '2' } }),
    )
    expect(file.truncations).toEqual([0])
    expect([...file.bytes]).toEqual([9, 9])
  })

  it('treats a file the server already has in full as finished', async () => {
    const file = new SyncFile(new Uint8Array([1, 2, 3, 4]))
    const { messages } = await runSaver(file, async () => new Response(null, { status: 416 }))
    expect(messages).toEqual([{ done: true, size: 4 }])
    expect(file.writes).toBe(0)
    expect([...file.bytes]).toEqual([1, 2, 3, 4])
    expect(file.closed).toBe(true)
  })

  it('stops when the password gate answers, and closes the file', async () => {
    const { messages, file } = await runSaver(new SyncFile(new Uint8Array([1])), async () => new Response('no', { status: 401 }))
    expect(messages).toEqual([{ error: 'Password needed' }])
    expect(file.closed).toBe(true)
    expect(file.writes).toBe(0)
  })

  it('says when the server refuses, and when the download stops early', async () => {
    const refused = await runSaver(new SyncFile(), async () => new Response('no', { status: 500 }))
    expect(refused.messages).toEqual([{ error: 'Server said 500' }])
    expect(refused.file.closed).toBe(true)

    const short = await runSaver(new SyncFile(), async () =>
      new Response(streamOf([new Uint8Array([1, 2])]), { status: 200, headers: { 'content-length': '10' } }),
    )
    expect(short.messages).toEqual([{ error: 'Download stopped early' }])
    expect(short.file.closed).toBe(true)
  })

  it('reports progress only after another 8 MB, then the finished size', async () => {
    const first = new Uint8Array(8_000_000)
    const second = new Uint8Array([7])
    const { messages, file } = await runSaver(new SyncFile(), async () =>
      new Response(streamOf([first, second]), { status: 200, headers: { 'content-length': '8000001' } }),
    )
    expect(messages).toEqual([
      { at: 8_000_001, total: 8_000_001 },
      { done: true, size: 8_000_001 },
    ])
    expect(file.bytes.byteLength).toBe(8_000_001)
    expect(file.bytes[8_000_000]).toBe(7)
    expect(file.closed).toBe(true)
  })

  it('closes the file when saving cannot start', async () => {
    const messages: Record<string, unknown>[] = []
    const scope: WorkerScope = {
      onmessage: null,
      postMessage: (message) => {
        messages.push(message)
      },
    }
    vi.stubGlobal('self', scope)
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => { throw new Error('storage denied') } } })
    await loadSaver()
    await scope.onmessage!({ data: { url: '/maps/south-island.pmtiles', name: NAME } })
    expect(messages).toEqual([{ error: 'storage denied' }])
  })
})
