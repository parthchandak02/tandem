import { describe, expect, it } from 'vitest'
import { overlay } from '../shared/changes'
import { parseTrip } from '../shared/trip'
import { outfitRow, packingList, suggestWear, wearing } from '../shared/wear'
import type { WeatherReading } from '../shared/weather'
import { doc, setCell, trip } from './helpers'

const reading = (r: Partial<WeatherReading>): WeatherReading => ({ date: '2027-04-12', name: 'Kyoto', kind: 'forecast', code: null, high: 18, low: 9, rainChance: 10, rainMm: 0, wind: null, gusts: null, sunrise: '', sunset: '', uv: null, ...r })
const pieces = (s: { pieces: { piece: string }[] }) => s.pieces.map((p) => p.piece)

describe('what to wear', () => {
  const t = trip()
  const day2 = t.days.find((d) => d.day === 2)!

  it('a hiking day gets boots and hiking layers, and rain adds a rain jacket', () => {
    const dry = suggestWear(t, day2, { cut: 'mens', style: 'casual' }, [reading({})])
    expect(pieces(dry)).toEqual(expect.arrayContaining(['Hiking pants', 'Hiking boots']))
    expect(dry.hint).toBe('Hike')
    const wet = suggestWear(t, day2, { cut: 'womens', style: 'casual' }, [reading({ rainChance: 80 })])
    expect(wet.hint).toBe('Rain')
    expect(pieces(wet)).toEqual(expect.arrayContaining(['Rain jacket', 'Waterproof hiking boots', 'Hiking leggings or pants']))
  })

  it('hot pools mean swimwear and a towel', () => {
    const t3 = trip()
    const day3 = t3.days.find((d) => d.day === 3)!
    expect(pieces(suggestWear(t3, day3, { cut: '', style: 'casual' }, [reading({ high: 20 })]))).toEqual(expect.arrayContaining(['Swimwear', 'Quick-dry towel']))
  })

  it('a dinner out follows the cut and the style', () => {
    const t2 = trip((r) => {
      setCell(r, 'Itinerary', 'it-0006', 'Kind', 'Meal')
      setCell(r, 'Itinerary', 'it-0006', 'Status', 'No booking')
      setCell(r, 'Itinerary', 'it-0006', 'Plan', 'Kaiseki dinner')
    })
    const d = t2.days.find((x) => x.day === 2)!
    expect(pieces(suggestWear(t2, d, { cut: 'mens', style: 'dressy' }, [reading({})]))).toContain('Blazer, collared shirt and chinos')
    expect(pieces(suggestWear(t2, d, { cut: 'womens', style: 'casual' }, [reading({})]))).toContain('Dress or nice top and trousers')
  })

  it('a cold day adds warm layers; typical weather is flagged', () => {
    const s = suggestWear(t, day2, { cut: '', style: 'casual' }, [reading({ high: 9, low: 2, kind: 'typical' })])
    expect(pieces(s)).toEqual(expect.arrayContaining(['Fleece or merino layer', 'Down jacket']))
    expect(s.typical).toBe(true)
  })

  it('a cold mountain counts even when the night is somewhere warm', () => {
    const s = suggestWear(t, day2, { cut: '', style: 'casual' }, [reading({ high: 20, low: 12 }), reading({ name: 'Ski field', high: 13, low: 3, kind: 'typical', rainChance: 50 })])
    expect(pieces(s)).toEqual(expect.arrayContaining(['Down jacket', 'Warm hat and gloves', 'Rain jacket']))
    expect(s.pieces.find((p) => p.piece === 'Down jacket')!.why).toBe('Ski field, 13° / 3°')
    expect(s.pieces.find((p) => p.piece === 'Rain jacket')!.why).toBe('Rain 5 in 10 days')
  })

  it('a day on the water never suggests jeans', () => {
    const t3 = trip()
    const s = suggestWear(t3, t3.days.find((d) => d.day === 3)!, { cut: '', style: 'casual' }, [reading({ high: 20 })])
    expect(pieces(s)).toContain('Dry clothes for after')
    expect(pieces(s).join()).not.toMatch(/jeans/)
  })

  it('a traveller\'s own picks win over the suggestions', () => {
    expect(wearing(t.outfits, 2, 'Alex', [{ piece: 'Hiking boots', why: '' }])).toEqual({ pieces: ['Grey hoodie', 'Trail runners'], picked: true })
    expect(wearing(t.outfits, 2, 'Sam', [{ piece: 'Hiking boots', why: '' }])).toEqual({ pieces: ['Hiking boots'], picked: false })
  })

  it('finds a queued or cleared outfit row for follow-up edits, and skips deleted ones', () => {
    const base = doc()
    const queuedAdd = overlay(base, [
      { op: 'add', id: 'c1', tripId: base.tripId, tab: 'Outfits', rowId: 'ou-sam1', row: { Day: 'Day 2', Who: 'Sam', Pieces: 'Hiking pants' }, at: '2027-01-05T10:00:01Z' },
    ])
    expect(outfitRow(parseTrip(queuedAdd).outfits, 2, 'Sam')?.id).toBe('ou-sam1')

    const cleared = overlay(queuedAdd, [
      { op: 'set', id: 'c2', tripId: base.tripId, tab: 'Outfits', rowId: 'ou-sam1', column: 'Pieces', oldValue: 'Hiking pants', newValue: '', at: '2027-01-05T10:00:02Z' },
    ])
    expect(outfitRow(parseTrip(cleared).outfits, 2, 'Sam')?.id).toBe('ou-sam1')

    const removed = overlay(queuedAdd, [
      { op: 'set', id: 'c3', tripId: base.tripId, tab: 'Outfits', rowId: 'ou-sam1', column: 'Deleted', oldValue: '', newValue: 'TRUE', at: '2027-01-05T10:00:03Z' },
    ])
    expect(outfitRow(parseTrip(removed).outfits, 2, 'Sam')).toBeUndefined()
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
  it('gives each type of clothing its own icon', async () => {
    const { typeOf } = await import('../shared/wear')
    const types: Record<string, string> = {
      'Rain jacket with a hood': 'rain', 'Red raincoat': 'rain', 'Down jacket': 'puffer', 'Puffer jacket': 'puffer', 'Packable vest': 'vest', 'Light jacket for the evening': 'coat',
      'Quarter-zip': 'quarterzip', 'Fleece or merino layer': 'fleece', 'Merino base top': 'base', 'Grey hoodie': 'hoodie', 'Wool sweater': 'sweater',
      Tee: 'tee', 'Quick-dry tees': 'tee', 'White T-shirt': 'tee', 'Long-sleeve sun shirt': 'sunshirt', 'Navy linen shirt': 'collared', 'Collared shirt and chinos': 'collared', 'Dress and smart shoes': 'dress',
      Shorts: 'shorts', 'Casual trousers': 'trousers', 'Hiking trousers': 'hiking', 'Thermal leggings': 'leggings', Jeans: 'jeans',
      'Waterproof hiking boots': 'boots', 'Trail runners': 'trail', 'Water sandals': 'sandals', 'Shoes that can get wet': 'sandals', 'Slip-on shoes': 'slipons', 'Merino hiking socks': 'socks', 'Comfortable walking shoes': 'sneakers',
      Beanie: 'beanie', 'Warm hat and gloves': 'beanie', 'Light gloves': 'gloves', Cap: 'cap', 'Sun hat and sunglasses': 'sunhat', Sunglasses: 'sunglasses', Buff: 'scarf',
      Swimwear: 'swimsuit', 'Quick-dry towel': 'towel', 'Sports bras': 'sportsbra', Bra: 'bra', Underwear: 'underwear', 'Sleep set': 'pyjamas', 'Dry clothes for after': 'clothes',
    }
    expect(Object.fromEntries(Object.keys(types).map((p) => [p, typeOf(p)]))).toEqual(types)
    expect(typeOf('Swimwear', 'mens')).toBe('trunks')
    expect(typeOf('Power bank')).toBeNull()
  })
  it('a day names what everyone wears, and only the kind when they differ', async () => {
    const { dayChips } = await import('../shared/wear')
    const words = (rows: string[][], max?: number) => dayChips(rows, max).map((c) => c.word)
    expect(words([['Tee', 'Quarter-zip', 'Rain jacket', 'Light gloves', 'Trail runners'], ['Tee', 'Fleece', 'Rain jacket', 'Light gloves', 'Trail runners']]))
      .toEqual(['Rain jacket', 'Layers', 'Gloves', 'Trail shoes'])
    expect(words([['Hiking pants', 'Hiking boots', 'Rain jacket', 'Sun hat', 'Fleece']], 3)).toEqual(['Rain jacket', 'Fleece', 'Sun hat'])
    expect(words([['Linen shirt and shorts']])).toEqual(['Everyday clothes'])
  })
})
