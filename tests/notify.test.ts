import { describe, expect, it } from 'vitest'
import { ALERT_KINDS, cleanPrefs, DEFAULT_PREFS } from '../shared/notify'

describe('reminder choices', () => {
  it('turns every kind on when nothing was saved', () => {
    expect(cleanPrefs(undefined)).toEqual(DEFAULT_PREFS)
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS)
    expect(cleanPrefs('nope')).toEqual(DEFAULT_PREFS)
    expect(Object.keys(cleanPrefs({}))).toEqual(Object.keys(ALERT_KINDS))
  })

  it('keeps only real true or false, and fills the rest from the defaults', () => {
    expect(cleanPrefs({ book: false, partner: false, weather: 'off', mystery: true })).toEqual({
      ...DEFAULT_PREFS,
      book: false,
      partner: false,
    })
  })

  it('lets someone turn a kind back on after turning it off', () => {
    expect(cleanPrefs({ ...DEFAULT_PREFS, daily: false, start: true }).daily).toBe(false)
    expect(cleanPrefs({ daily: true }).daily).toBe(true)
  })
})
