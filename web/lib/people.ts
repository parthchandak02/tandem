// Travellers' standing details: read from the server, kept on the phone for when there's no signal.
import { useEffect, useState } from 'react'
import type { Person } from '../../shared/people'
import { browserStorage } from './storage'
import { VIEW } from './view'

const KEY = 'people'
// The view-only copy never sees anyone's details or codes, even ones cached on this phone.
const cached = (): Person[] => {
  if (VIEW) return []
  try {
    return JSON.parse(browserStorage()?.getItem(KEY) ?? '[]') as Person[]
  } catch {
    return []
  }
}

export function usePeople(): [Person[], (p: Person) => Promise<string | null>] {
  const [people, setPeople] = useState<Person[]>(cached)
  useEffect(() => {
    if (VIEW) return
    void fetch('/api/people')
      .then((r) => (r.ok ? (r.json() as Promise<Person[]>) : null))
      .then((list) => {
        if (!list) return
        browserStorage()?.setItem(KEY, JSON.stringify(list))
        setPeople(list)
      })
      .catch(() => {})
  }, [])
  /** Saves straight away, so it needs signal. Returns an error message, or null when saved. */
  const save = async (p: Person) => {
    if (VIEW) return 'This is a view-only copy.'
    try {
      const res = await fetch(`/api/people/${encodeURIComponent(p.name)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) })
      if (!res.ok) return 'Could not save. Try again.'
      const saved = (await res.json()) as Person
      const next = [...people.filter((x) => x.name !== saved.name), saved]
      browserStorage()?.setItem(KEY, JSON.stringify(next))
      setPeople(next)
      return null
    } catch {
      return 'No signal. Saving needs a connection.'
    }
  }
  return [people, save]
}
