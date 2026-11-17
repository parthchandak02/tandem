import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFS } from '../shared/notify'
import { blankPerson, cleanPerson, codesFor, DEFAULT_RENTAL, DEFAULT_WEAR } from '../shared/people'

const parth = cleanPerson('Parth', { rentalCar: 'Avis', codes: [{ id: 'a', label: 'Avis Worldwide Discount (AWD)', code: 'D008408' }, { id: 'b', label: 'Air New Zealand Airpoints', code: '123' }] })

describe('travellers', () => {
  it('starts with Avis for rental cars', () => expect(cleanPerson('Richa', {}).rentalCar).toBe(DEFAULT_RENTAL))
  it('drops codes with nothing in them and trims long text', () => {
    const p = cleanPerson('X', { codes: [{ label: 'x', code: '' }, { label: 'y'.repeat(500), code: 'Z' }] })
    expect(p.codes).toHaveLength(1)
    expect(p.codes[0].label.length).toBe(200)
  })
  it('puts the rental car code on a rental car booking', () => {
    expect(codesFor([parth], 'Rental car, Christchurch to Queenstown').map((c) => c.code.code)).toEqual(['D008408'])
  })
  it('puts a company code on that company\'s booking', () => {
    expect(codesFor([parth], 'Flight home: Air New Zealand NZ8').map((c) => c.code.code)).toEqual(['123'])
  })
  it('stays quiet elsewhere', () => expect(codesFor([parth], 'Whale Watch Kaikoura')).toEqual([]))

  it('blank people start with every reminder on and neutral wear', () => {
    const p = blankPerson('Sam')
    expect(p.alerts).toEqual(DEFAULT_PREFS)
    expect(p.wear).toEqual(DEFAULT_WEAR)
  })

  it('loads reminder and wear choices, and drops junk values', () => {
    const p = cleanPerson('Sam', {
      alerts: { book: false, partner: 1, weather: false },
      wear: { cut: 'womens', style: 'smart' },
    })
    expect(p.alerts).toEqual({ ...DEFAULT_PREFS, book: false, weather: false })
    expect(p.wear).toEqual({ cut: 'womens', style: 'smart' })
    expect(cleanPerson('Sam', { wear: { cut: 'kids', style: 'loud' } }).wear).toEqual(DEFAULT_WEAR)
  })
})
