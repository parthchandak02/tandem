import { describe, expect, it } from 'vitest'
import { packGroups, runs, splitShared } from '../shared/wear'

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
