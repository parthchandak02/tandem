// Which uploaded documents this phone holds, for the offline marks in Wallet and on the trip sheet.
import { useEffect, useState } from 'react'
import { onDocCacheChange, savedDocFiles } from '../../shared/documents'
import type { TripDocument } from '../../shared/trip'

const EMPTY_SET: ReadonlySet<string> = new Set()

/** The uploaded files saved on this phone, kept current as files are saved. Null while still checking. */
export function useDocCache(docs: TripDocument[], override?: ReadonlySet<string> | null): ReadonlySet<string> | null {
  const key = [...new Set(docs.map((d) => d.file).filter(Boolean))].join('\0')
  const [saved, setSaved] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    if (override !== undefined || !key) return
    let active = true
    let seq = 0
    const files = key.split('\0').map((file) => ({ file }))
    const check = () => {
      const id = ++seq
      void savedDocFiles(files).then((set) => {
        if (active && id === seq) setSaved(set)
      })
    }
    const onVisible = () => {
      if (!document.hidden) check()
    }
    check()
    const off = onDocCacheChange(check)
    window.addEventListener('hashchange', check)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      off()
      window.removeEventListener('hashchange', check)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, override])
  if (override !== undefined) return override
  return key ? saved : EMPTY_SET
}
