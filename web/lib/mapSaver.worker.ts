// Saves the map file into the phone's private storage. Runs in a worker because only workers can
// write there on every Safari version. An interrupted download picks up where it stopped.
interface SyncFile {
  getSize(): number
  truncate(size: number): void
  write(data: Uint8Array, options: { at: number }): number
  flush(): void
  close(): void
}
interface Job {
  url: string
  name: string
}

const send = (m: Record<string, unknown>) => self.postMessage(m)

self.onmessage = async ({ data: { url, name } }: MessageEvent<Job>) => {
  let file: SyncFile | null = null
  try {
    const root = await navigator.storage.getDirectory()
    const handle = await root.getFileHandle(name, { create: true })
    file = await (handle as unknown as { createSyncAccessHandle(): Promise<SyncFile> }).createSyncAccessHandle()
    let at = file.getSize()
    const res = await fetch(url, { credentials: 'same-origin', headers: at ? { Range: `bytes=${at}-` } : {} })
    if (res.status === 416) return send({ done: true, size: at })
    if (res.status === 401) throw new Error('Password needed')
    if (!res.ok || !res.body) throw new Error(`Server said ${res.status}`)
    if (res.status === 200) {
      file.truncate(0)
      at = 0
    }
    const total = at + Number(res.headers.get('content-length') ?? 0)
    const reader = res.body.getReader()
    let flushed = at
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      file.write(value, { at })
      at += value.length
      if (at - flushed > 8_000_000) {
        file.flush()
        flushed = at
        send({ at, total })
      }
    }
    file.flush()
    if (total && at !== total) throw new Error('Download stopped early')
    send({ done: true, size: at })
  } catch (e) {
    send({ error: e instanceof Error ? e.message : 'Save failed' })
  } finally {
    file?.close()
  }
}
