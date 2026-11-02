// One map source for the whole app. Best first: the full file saved on the phone, the server, then
// the small overview that ships inside the app, so the map is never blank with no signal.
import { FetchSource, type RangeResponse, type Source } from 'pmtiles'
import { getPref, setPref } from './db'

const NAME = 'south-island.pmtiles'
const URL_PATH = `/maps/${NAME}`
const SAVED_PREF = 'mapSaved'
const OVERVIEW_PATH = '/map/overview.pmtiles'
const PROBE_MS = 4000

export type MapSource = 'saved' | 'server' | 'basic'

let file: File | null = null
const remote = new FetchSource(URL_PATH)
let overview: Promise<ArrayBuffer> | null = null
/** Decided once on load: a map's byte offsets belong to one file, so it can't change mid-session. */
let chosen: Promise<MapSource> | null = null

export function mapSource(): Promise<MapSource> {
  chosen ??= (async () => {
    await mapState()
    if (file) return 'saved'
    try {
      await remote.getBytes(0, 1024, AbortSignal.timeout(PROBE_MS))
      return 'server'
    } catch {
      return 'basic'
    }
  })()
  return chosen
}

export const tiles: Source = {
  getKey: () => 'south-island',
  getBytes: async (offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> => {
    const source = await mapSource()
    if (source === 'saved' && file) return { data: await file.slice(offset, offset + length).arrayBuffer() }
    if (source === 'server') return remote.getBytes(offset, length, signal, etag)
    overview ??= fetch(OVERVIEW_PATH).then((res) => res.arrayBuffer())
    return { data: (await overview).slice(offset, offset + length) }
  },
}

export interface MapState {
  saved: boolean
  /** Whether iOS promised not to clear this site's storage on its own. */
  persisted: boolean
  bytes: number
  supported: boolean
}

const supported = () => 'storage' in navigator && 'getDirectory' in navigator.storage && 'Worker' in window

/** Loads the saved file if there is one, and reports what the phone holds. */
export async function mapState(): Promise<MapState> {
  const base = { saved: false, persisted: false, bytes: 0, supported: supported() }
  if (!base.supported) return base
  const persisted = (await navigator.storage.persisted?.()) ?? false
  const expected = await getPref(SAVED_PREF)
  if (!expected) return { ...base, persisted }
  try {
    const root = await navigator.storage.getDirectory()
    const found = await (await root.getFileHandle(NAME)).getFile()
    if (String(found.size) !== expected) return { ...base, persisted }
    file = found
    return { ...base, persisted, saved: true, bytes: found.size }
  } catch {
    return { ...base, persisted }
  }
}

export function saveMap(onProgress: (share: number) => void): Promise<MapState> {
  return new Promise((resolve, reject) => {
    void navigator.storage.persist?.()
    const worker = new Worker(new URL('./mapSaver.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = async ({ data }) => {
      if (data.total) onProgress(data.at / data.total)
      if (data.error) {
        worker.terminate()
        reject(new Error(data.error))
      }
      if (data.done) {
        worker.terminate()
        await setPref(SAVED_PREF, String(data.size))
        resolve(await mapState())
      }
    }
    worker.onerror = () => {
      worker.terminate()
      reject(new Error('Save failed'))
    }
    worker.postMessage({ url: URL_PATH, name: NAME })
  })
}
