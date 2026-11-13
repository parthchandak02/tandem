import { describe, expect, test } from 'vitest'
import { FOLDED, MIN_ROW, PX_PER_MINUTE, scaleDay, span } from '../shared/scale'
import { dayItems } from '../shared/time'
import { setCell, trip } from './helpers'

describe('the expanded day', () => {
  test('a long plan is a tall row; a short one keeps the list height', () => {
    const t = trip()
    const s = scaleDay(t, dayItems(t, 2))
    // Fushimi Inari runs 8:00 to 11:00 in the sample: three hours.
    expect(s.get('it-0004')!.height).toBe(Math.round(180 * PX_PER_MINUTE))
    const t2 = trip((r) => { setCell(r, 'Itinerary', 'it-0005', 'Start', '13:00'); setCell(r, 'Itinerary', 'it-0005', 'End', '13:20') })
    expect(scaleDay(t2, dayItems(t2, 2)).get('it-0005')!.height).toBe(MIN_ROW)
  })

  test('time between plans shows as free time, and long gaps fold', () => {
    const t = trip()
    // 11:00 to 13:00 is two hours free: folded.
    const tea = scaleDay(t, dayItems(t, 2)).get('it-0005')!
    expect(tea.freeBefore).toBe(120)
    expect(tea.folded).toBe(true)
    expect(tea.gapPx).toBe(FOLDED)
    const t2 = trip((r) => setCell(r, 'Itinerary', 'it-0005', 'Start', '11:40'))
    const near = scaleDay(t2, dayItems(t2, 2)).get('it-0005')!
    expect(near.freeBefore).toBe(40)
    expect(near.folded).toBe(false)
    expect(near.gapPx).toBeGreaterThanOrEqual(26)
  })

  test('the first plan and untimed plans have no gap above them', () => {
    const t = trip()
    const s = scaleDay(t, dayItems(t, 2))
    expect(s.get('it-0004')!.freeBefore).toBe(0)
    const t2 = trip((r) => { setCell(r, 'Itinerary', 'it-0005', 'Start', ''); setCell(r, 'Itinerary', 'it-0005', 'End', '') })
    expect(scaleDay(t2, dayItems(t2, 2)).get('it-0005')).toEqual({ height: MIN_ROW, freeBefore: 0, gapPx: 0, folded: false })
  })

  test('lengths read the way people say them', () => {
    expect([span(45), span(60), span(150)]).toEqual(['45m', '1h', '2h 30m'])
  })
})
