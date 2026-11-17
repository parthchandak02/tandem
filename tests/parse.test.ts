import { describe, expect, it } from 'vitest'
import { sampleRaw } from '../sample/sample-trip'
import { canonical, parseTab, toIsoDate, toTime } from '../shared/doc'
import { COLUMNS } from '../shared/format'
import { doc, trip } from './helpers'

describe('parsing', () => {
  it('reads settings and every tab of the sample', () => {
    const t = trip()
    expect(t.name).toBe('Sample: Kyoto and Hakone')
    expect(t.travellers).toEqual(['Alex', 'Sam'])
    expect(t.fxRate).toBe(0.007)
    expect(t.days).toHaveLength(5)
    expect(t.items).toHaveLength(9)
    expect(t.items[4].costTotal).toBe(12000)
    expect(t.bookings[0].itemIds).toEqual(['it-0001', 'it-0009'])
    expect(doc().missingTabs).toEqual([])
  })

  it('format tolerance: extra columns and reordered columns change nothing', () => {
    const raw = sampleRaw()
    const before = doc(raw).tabs.Itinerary
    const moved = raw.Itinerary!.map((r) => ['custom', ...[...r].reverse()])
    moved[0][0] = 'My own column'
    const after = parseTab('Itinerary', moved).rows
    expect(after).toEqual(before)
  })

  it('skips how-to notes under the table, flags a broken row', () => {
    const values = [
      COLUMNS.Bookings,
      ['bk-1', 'Now', '', 'Real row'],
      [],
      ['To add a booking: right-click a row'],
      ['', 'Now', '', 'Stray row with no ID'],
    ]
    const parsed = parseTab('Bookings', values)
    expect(parsed.rows).toHaveLength(1)
    expect(parsed.orphans).toHaveLength(1)
    expect(parsed.rowIndex.get('bk-1')).toBe(2)
  })

  it('finds the header even when it is not row 1', () => {
    const parsed = parseTab('Checklist', [['Notes for humans'], [], COLUMNS.Checklist, ['ck-1', 'Docs']])
    expect(parsed.rows[0].Category).toBe('Docs')
    expect(parsed.rowIndex.get('ck-1')).toBe(4)
  })

  it('normalises the date and time forms Sheets shows', () => {
    expect(toIsoDate('January 22, 2027 (Fri)')).toBe('2027-01-22')
    expect(toIsoDate('24 Jan 2027')).toBe('2027-01-24')
    expect(toIsoDate('2027-01-24')).toBe('2027-01-24')
    expect(toIsoDate('Early Dec')).toBe('')
    expect(toTime('1:30 PM')).toBe('13:30')
    expect(toTime('12:15 AM')).toBe('00:15')
    expect(toTime('5:30')).toBe('05:30')
    expect(toTime('Afternoon')).toBe('')
  })

  it('reads day-first slash dates instead of inventing month 25', () => {
    // A day over 12 can only be DMY (common when Sheets or a phone is set to NZ or India).
    // The old code always treated the first number as the month, so 25/12/2027 became
    // 2027-25-12, and dayLabel then threw RangeError on the Bookings deadline tag.
    expect(toIsoDate('25/12/2027')).toBe('2027-12-25')
    expect(toIsoDate('12/25/2027')).toBe('2027-12-25')
    expect(toIsoDate('4/10/2027')).toBe('2027-04-10')
    expect(toIsoDate('31/02/2027')).toBe('')
  })

  it('drops impossible calendar dates from every form, not only slash', () => {
    // Slash dates already reject Feb 31. ISO and month-name forms used to keep 2027-13-01
    // or Jan 32, and dayLabel then threw RangeError on Bookings and search.
    expect(toIsoDate('2027-13-01')).toBe('')
    expect(toIsoDate('2027-00-15')).toBe('')
    expect(toIsoDate('2027-02-00')).toBe('')
    expect(toIsoDate('2027-02-31')).toBe('')
    expect(toIsoDate('Jan 32, 2027')).toBe('')
    expect(toIsoDate('31 Feb 2027')).toBe('')
    expect(toIsoDate('2027-01-22')).toBe('2027-01-22')
  })

  it('compares cells by meaning, not display', () => {
    expect(canonical('Cost total', '$1,082.00')).toBe(canonical('Cost total', '1082'))
    expect(canonical('Start', '1:30 PM')).toBe(canonical('Start', '13:30'))
    expect(canonical('Done', 'true')).toBe('TRUE')
    expect(canonical('Done', '')).toBe('FALSE')
  })
})
