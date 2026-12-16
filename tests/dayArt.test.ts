import { describe, expect, it } from 'vitest'
import { dayArt, sceneOf } from '../shared/dayArt'
import { setCell, trip } from './helpers'

// Each day header shows one drawing that sums the day up (Parth, 16 Dec 2026).
describe('day drawings', () => {
  it('reads what a plan is about, the most telling words first', () => {
    expect(sceneOf('Swim with dolphins')).toBe('dolphins')
    expect(sceneOf('River rafting')).toBe('rafting')
    expect(sceneOf('Glowworm caving')).toBe('cave')
    expect(sceneOf('Twin Creek Falls')).toBe('falls')
    expect(sceneOf('Mountain carts')).toBe('road')
    expect(sceneOf('Sunrise kayak on the sound')).toBe('fiord')
    // "Sealy Ridge" is a walk, not a seal colony.
    expect(sceneOf('Sealy Ridge Track')).toBe('peaks')
    expect(sceneOf('Seal colony walk')).toBe('seals')
    expect(sceneOf('Fly ZZ8 home')).toBe('plane')
  })
  it('follows the day\'s plans, and a day of flights is a plane', () => {
    const t = trip()
    const flying = t.days.find((d) => t.items.some((i) => i.day === d.day && i.kind === 'Flight' && !i.placeId) && !t.items.some((i) => i.day === d.day && i.placeId))
    if (flying) expect(dayArt(t, flying).scene).toBe('plane')
    for (const d of t.days) expect(dayArt(t, d).scene).toBeTruthy()
  })
  it('a day\'s own Art wins: a scene name, or an image to show instead', () => {
    const base = trip()
    const day = base.days[1]
    const named = trip((raw) => setCell(raw, 'Days', day.id, 'Art', 'cove'))
    expect(dayArt(named, named.days[1])).toMatchObject({ scene: 'cove', image: '', from: 'day' })
    const image = trip((raw) => setCell(raw, 'Days', day.id, 'Art', '/art/day1.png'))
    expect(dayArt(image, image.days[1])).toMatchObject({ image: '/art/day1.png', from: 'day' })
    // A word that is not a scene is ignored rather than drawn wrong.
    const junk = trip((raw) => setCell(raw, 'Days', day.id, 'Art', 'unicorns'))
    expect(dayArt(junk, junk.days[1]).from).not.toBe('day')
  })
})
