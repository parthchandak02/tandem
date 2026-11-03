import { describe, expect, it } from 'vitest'
import { cleanPerson, codesFor, DEFAULT_RENTAL } from '../shared/people'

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
})
