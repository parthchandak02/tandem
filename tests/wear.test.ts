import { describe, expect, it } from 'vitest'
import { packGroups, packingList, runs, splitShared, suggestWear, wearing } from '../shared/wear'
import type { WeatherReading } from '../shared/weather'
import { setCell, trip } from './helpers'

const reading = (r: Partial<WeatherReading>): WeatherReading => ({ date: '2027-04-12', name: 'Kyoto', kind: 'forecast', code: null, high: 18, low: 9, rainChance: 10, rainMm: 0, wind: null, gusts: null, sunrise: '', sunset: '', uv: null, ...r })
const pieces = (s: { pieces: { piece: string }[] }) => s.pieces.map((p) => p.piece)

describe('what to wear', () => {
  const t = trip()
  const day2 = t.days.find((d) => d.day === 2)!

  it('a hiking day gets boots and hiking layers, and rain adds a rain jacket', () => {
    const dry = suggestWear(t, day2, { cut: 'mens', style: 'casual' }, reading({}))
    expect(pieces(dry)).toEqual(expect.arrayContaining(['Hiking pants', 'Hiking boots']))
    expect(dry.hint).toBe('Hike')
    const wet = suggestWear(t, day2, { cut: 'womens', style: 'casual' }, reading({ rainChance: 80 }))
    expect(wet.hint).toBe('Rain')
    expect(pieces(wet)).toEqual(expect.arrayContaining(['Rain jacket', 'Waterproof hiking boots', 'Hiking leggings or pants']))
  })

  it('hot pools mean swimwear and a towel', () => {
    const t3 = trip()
    const day3 = t3.days.find((d) => d.day === 3)!
    expect(pieces(suggestWear(t3, day3, { cut: '', style: 'casual' }, reading({ high: 20 })))).toEqual(expect.arrayContaining(['Swimwear', 'Quick-dry towel']))
  })

  it('a dinner out follows the cut and the style', () => {
    const t2 = trip((r) => {
      setCell(r, 'Itinerary', 'it-0006', 'Kind', 'Meal')
      setCell(r, 'Itinerary', 'it-0006', 'Status', 'No booking')
      setCell(r, 'Itinerary', 'it-0006', 'Plan', 'Kaiseki dinner')
    })
    const d = t2.days.find((x) => x.day === 2)!
    expect(pieces(suggestWear(t2, d, { cut: 'mens', style: 'dressy' }, reading({})))).toContain('Blazer, collared shirt and chinos')
    expect(pieces(suggestWear(t2, d, { cut: 'womens', style: 'casual' }, reading({})))).toContain('Dress or nice top and trousers')
  })

  it('a cold day adds warm layers; typical weather is flagged', () => {
    const s = suggestWear(t, day2, { cut: '', style: 'casual' }, reading({ high: 9, low: 2, kind: 'typical' }))
    expect(pieces(s)).toEqual(expect.arrayContaining(['Fleece or merino layer', 'Down jacket']))
    expect(s.typical).toBe(true)
  })

  it('a traveller\'s own picks win over the suggestions', () => {
    expect(wearing(t.outfits, 2, 'Alex', [{ piece: 'Hiking boots', why: '' }])).toEqual({ pieces: ['Grey hoodie', 'Trail runners'], picked: true })
    expect(wearing(t.outfits, 2, 'Sam', [{ piece: 'Hiking boots', why: '' }])).toEqual({ pieces: ['Hiking boots'], picked: false })
  })

  it('the packing list counts the days each piece is worn', () => {
    expect(packingList([{ pieces: ['Rain jacket', 'Boots'] }, { pieces: ['Rain jacket'] }, { pieces: ['Swimwear', 'Swimwear'] }])).toEqual([
      { piece: 'Rain jacket', days: 2 }, { piece: 'Boots', days: 1 }, { piece: 'Swimwear', days: 1 },
    ])
  })
})

describe('clothing kinds for the mini icons', () => {
  it('reads what kind each piece is', async () => {
    const { kindOf } = await import('../shared/wear')
    expect(['Rain jacket', 'Down jacket', 'Fleece or merino layer', 'Waterproof hiking boots', 'Swimwear', 'Quick-dry towel', 'Sun hat and sunglasses', 'Collared shirt and chinos', 'Hiking pants'].map(kindOf))
      .toEqual(['jacket', 'jacket', 'layer', 'shoe', 'swim', 'swim', 'hat', 'smart', 'bottom'])
  })
  it('shows the few that set the day apart, everyday clothes only when nothing else', async () => {
    const { chipKinds } = await import('../shared/wear')
    expect(chipKinds(['Hiking pants', 'Hiking boots', 'Rain jacket', 'Sun hat', 'Fleece'])).toEqual(['jacket', 'shoe', 'layer'])
    expect(chipKinds(['Linen shirt and shorts'])).toEqual(['top'])
  })
})

describe('Wear tab helpers', () => {
  it('shows what both wear once and only the differences per person', () => {
    const r = splitShared([
      { who: 'A', pieces: ['Rain jacket', 'Hiking boots', 'Chinos'] },
      { who: 'B', pieces: ['Hiking boots', 'Rain jacket', 'Dress'] },
    ])
    expect(r.shared).toEqual(['Rain jacket', 'Hiking boots'])
    expect(r.own).toEqual([{ who: 'A', pieces: ['Chinos'] }, { who: 'B', pieces: ['Dress'] }])
  })

  it('groups the packing list like a suitcase, skipping empty groups', () => {
    const g = packGroups([{ piece: 'Swimwear' }, { piece: 'Hiking boots' }, { piece: 'Rain jacket' }, { piece: 'Joggers and a soft tee' }])
    expect(g.map((x) => x.label)).toEqual(['Clothes', 'Jackets', 'Shoes', 'Swim'])
  })

  it('merges back-to-back days with the same clothes, and only those', () => {
    const d = (day: number, hint: string, p: string) => ({ day: { day }, hint, rows: [{ who: 'A', pieces: [p] }] })
    const out = runs([d(1, 'Swim', 'x'), d(2, 'Swim', 'x'), d(3, 'Rain', 'x'), d(5, 'Rain', 'x')])
    expect(out.map((r) => r.map((x) => x.day.day))).toEqual([[1, 2], [3], [5]])
  })
})
