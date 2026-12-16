import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DRAWINGS, isDrawingLink, isDrawingName } from '../shared/drawings'

describe('day drawings', () => {
  const files = fs.readdirSync('web/drawings').filter((f) => f.endsWith('.svg')).map((f) => f.replace(/\.svg$/, '')).sort()
  it('has a file for every name the connector offers, and no strays', () => {
    expect(files).toEqual(Object.keys(DRAWINGS).sort())
  })
  it('keeps motion off for people who ask for less', () => {
    for (const f of files) expect(fs.readFileSync(`web/drawings/${f}.svg`, 'utf8')).toContain('prefers-reduced-motion')
  })
  it('takes a name or an image link, nothing else', () => {
    expect(isDrawingName('dolphins')).toBe(true)
    expect(isDrawingName('toString')).toBe(false)
    expect(isDrawingLink('/photos/drawings/day-7.png')).toBe(true)
    expect(isDrawingLink('https://example.com/a.png')).toBe(true)
    expect(isDrawingLink('javascript:alert(1)')).toBe(false)
    expect(isDrawingLink('http://example.com/a.png')).toBe(false)
  })
})
