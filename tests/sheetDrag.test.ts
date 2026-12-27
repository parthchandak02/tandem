import { describe, expect, it } from 'vitest'
import { settle } from '../web/lib/useSheetDrag'

const heights = { peek: 150, half: 380, tall: 620 }

describe('where the map sheet settles', () => {
  it('goes to the nearest stop when let go slowly', () => {
    expect(settle(heights, 170, 0)).toBe('peek')
    expect(settle(heights, 300, 0)).toBe('half')
    expect(settle(heights, 600, 0)).toBe('tall')
  })
  it('goes on to the next stop on a flick, however short', () => {
    expect(settle(heights, 180, 0.8)).toBe('half')
    expect(settle(heights, 400, 0.8)).toBe('tall')
    expect(settle(heights, 600, -0.8)).toBe('half')
    expect(settle(heights, 360, -0.8)).toBe('peek')
  })
  it('stays inside its range, and skips a stop a tall header has swallowed', () => {
    expect(settle(heights, 620, 2)).toBe('tall')
    expect(settle(heights, 150, -2)).toBe('peek')
    expect(settle({ peek: 400, half: 380, tall: 620 }, 420, 0.8)).toBe('tall')
  })
})
