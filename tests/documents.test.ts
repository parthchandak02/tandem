import { describe, expect, it } from 'vitest'
import { docHref, docsFor, hasOfflineDoc, isImage, isPdf, missingOfflineDocs, previewUrl } from '../shared/documents'
import { addRow, setCell, trip } from './helpers'

describe('documents', () => {
  it('shows Google Drive and Docs files inside the app', () => {
    expect(previewUrl('https://drive.google.com/file/d/1AbC-d_9/view?usp=sharing')).toBe('https://drive.google.com/file/d/1AbC-d_9/preview')
    expect(previewUrl('https://drive.google.com/open?id=1AbC')).toBe('https://drive.google.com/file/d/1AbC/preview')
    expect(previewUrl('https://docs.google.com/document/d/XyZ/edit')).toBe('https://docs.google.com/document/d/XyZ/preview')
    expect(previewUrl('https://www.booking.com/confirmation')).toBeNull()
    expect(previewUrl('not a link')).toBeNull()
  })

  it('finds the documents linked to a booking, including ones linked to its item, stay or flight', () => {
    expect(docsFor(trip(), 'bk-0003').map((d) => d.title)).toEqual(['Hotel Kyoto confirmation'])
    expect(docsFor(trip(), 'bk-0001')).toEqual([])
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0001', 'Item IDs', '')
      setCell(raw, 'Bookings', 'bk-0005', 'Item IDs', 'it-0007')
      addRow(raw, 'Documents', { ID: 'dc-item1', Title: 'E-ticket', Kind: 'Confirmation', File: '/files/sample/ticket.pdf', 'Linked to': 'it-0001' })
      addRow(raw, 'Documents', { ID: 'dc-item2', Title: 'Rail pass PDF', Kind: 'Confirmation', File: '/files/sample/rail.pdf', 'Linked to': 'it-0007' })
      addRow(raw, 'Documents', { ID: 'dc-stay1', Title: 'Stay PDF', Kind: 'Confirmation', File: '/files/sample/stay.pdf', 'Linked to': 'st-0003' })
      addRow(raw, 'Documents', { ID: 'dc-flight1', Title: 'Boarding pass', Kind: 'Confirmation', File: '/files/sample/boarding.pdf', 'Linked to': 'fl-0001' })
    })
    expect(docsFor(t, 'bk-0001').map((d) => d.id)).toEqual(['dc-item1', 'dc-flight1'])
    expect(docsFor(t, 'bk-0004').map((d) => d.id)).toEqual(['dc-stay1'])
    expect(docsFor(t, 'bk-0005').map((d) => d.id)).toEqual(['dc-item2'])
  })

  it('opens the uploaded copy first, and knows photos from PDFs', () => {
    const conf = trip().documents.find((d) => d.id === 'dc-0001')!
    expect(docHref(conf)).toBe(conf.link)
    expect(docHref({ ...conf, file: '/files/sample/ticket.pdf' })).toBe('/files/sample/ticket.pdf')
    expect(isPdf('/files/sample/ticket.pdf')).toBe(true)
    expect(isPdf('/files/sample/ticket.PDF')).toBe(true)
    expect(isImage('/files/sample/boarding.webp')).toBe(true)
    expect(isImage('/files/sample/boarding.heic')).toBe(true)
    expect(isImage('/files/sample/ticket.pdf')).toBe(false)
  })

  it('flags booked rows with link-only or no docs, and passes booked rows with an uploaded file', () => {
    // bk-0001: booked + uploaded file -> ok
    // bk-0003: booked + link only (dc-0001 in sample has Link but no File) -> gap
    // bk-0004: booked + no docs -> gap
    // bk-0002: unbooked + no docs -> ignored
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
      addRow(raw, 'Documents', {
        ID: 'dc-file',
        Title: 'Flight e-ticket PDF',
        Kind: 'Confirmation',
        File: '/files/sample/flights.pdf',
        'File name': 'flights.pdf',
        'Linked to': 'bk-0001',
      })
    })
    expect(hasOfflineDoc(t, 'bk-0001')).toBe(true)
    expect(hasOfflineDoc(t, 'bk-0003')).toBe(false)
    expect(hasOfflineDoc(t, 'bk-0004')).toBe(false)
    expect(missingOfflineDocs(t).map((b) => b.id)).toEqual(['bk-0003', 'bk-0004'])
  })

  it('counts a file linked only to the booking\'s item or stay', () => {
    // it-0001 -> bk-0001 via item.bookingId only; it-0007 -> bk-0005 via booking.itemIds only; st-0003 -> bk-0004 via stay.bookingId
    // bk-0002 (it-0005) and bk-0003 (st-0001) only get link-only docs on their item/stay, plus files on unrelated it-0003 and st-0002
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0001', 'Item IDs', '')
      setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0005', 'Item IDs', 'it-0007')
      setCell(raw, 'Bookings', 'bk-0005', 'Booked', 'TRUE')
      addRow(raw, 'Documents', { ID: 'dc-item1', Title: 'E-ticket', Kind: 'Confirmation', File: '/files/sample/ticket.pdf', 'Linked to': 'it-0001' })
      addRow(raw, 'Documents', { ID: 'dc-item2', Title: 'Rail pass PDF', Kind: 'Confirmation', File: '/files/sample/rail.pdf', 'Linked to': 'it-0007' })
      addRow(raw, 'Documents', { ID: 'dc-stay1', Title: 'Stay PDF', Kind: 'Confirmation', File: '/files/sample/stay.pdf', 'Linked to': 'st-0003' })
      addRow(raw, 'Documents', { ID: 'dc-link1', Title: 'Tea link', Kind: 'Confirmation', Link: 'https://example.com/tea', 'Linked to': 'it-0005' })
      addRow(raw, 'Documents', { ID: 'dc-link2', Title: 'Hotel link', Kind: 'Confirmation', Link: 'https://example.com/hotel', 'Linked to': 'st-0001' })
      addRow(raw, 'Documents', { ID: 'dc-other1', Title: 'Other item PDF', Kind: 'Confirmation', File: '/files/sample/other-item.pdf', 'Linked to': 'it-0003' })
      addRow(raw, 'Documents', { ID: 'dc-other2', Title: 'Other stay PDF', Kind: 'Confirmation', File: '/files/sample/other-stay.pdf', 'Linked to': 'st-0002' })
    })
    expect(hasOfflineDoc(t, 'bk-0001')).toBe(true)
    expect(hasOfflineDoc(t, 'bk-0004')).toBe(true)
    expect(hasOfflineDoc(t, 'bk-0005')).toBe(true)
    expect(hasOfflineDoc(t, 'bk-0002')).toBe(false)
    expect(hasOfflineDoc(t, 'bk-0003')).toBe(false)
    expect(missingOfflineDocs(t).map((b) => b.id)).toEqual(['bk-0002', 'bk-0003'])
  })
})
