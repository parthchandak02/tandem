import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DRAWINGS, isDrawingLink, isDrawingName } from '../shared/drawings'

describe('day drawings', () => {
  const all = fs.readdirSync('web/drawings').filter((f) => f.endsWith('.svg'))
  const moving = all.filter((f) => !f.endsWith('.still.svg'))
  const name = (f: string) => f.replace(/\.v\d+(\.still)?\.svg$/, '')
  it('has a moving and a still file for every name the connector offers, and no strays', () => {
    expect(moving.map(name).sort()).toEqual(Object.keys(DRAWINGS).sort())
    expect(all.filter((f) => f.endsWith('.still.svg')).map(name).sort()).toEqual(Object.keys(DRAWINGS).sort())
    for (const f of all) expect(f).toMatch(/^[\w-]+\.v\d+(\.still)?\.svg$/)
  })
  it('keeps motion off for people who ask for less, and stills still', () => {
    for (const f of moving) expect(fs.readFileSync(`web/drawings/${f}`, 'utf8')).toContain('prefers-reduced-motion')
    for (const f of all.filter((f) => f.endsWith('.still.svg'))) expect(fs.readFileSync(`web/drawings/${f}`, 'utf8')).not.toContain('animation')
  })
  it('stays cheap to repaint: no live filters', () => {
    for (const f of all) expect(fs.readFileSync(`web/drawings/${f}`, 'utf8')).not.toContain('<filter')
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
