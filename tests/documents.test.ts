import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cacheDocFile, docHref, docOfflineStatus, docsFor, hasOfflineDoc, hasSavedDoc, isImage, isPdf, isValidDocResponse, missingOfflineDocs, onDocCacheChange, previewUrl, savedDocFiles } from '../shared/documents'
import { DocLinks } from '../web/components/Documents'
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

  afterEach(() => vi.unstubAllGlobals())

  it('rejects redirected, non-2xx, and HTML responses and evicts poisoned HTML entries from the documents cache', async () => {
    const entries = new Map<string, Response>()
    const cache = {
      match: vi.fn(async (key: string) => entries.get(key)),
      put: vi.fn(async (key: string, res: Response) => { entries.set(key, res) }),
      delete: vi.fn(async (key: string) => entries.delete(key)),
    }
    vi.stubGlobal('caches', { open: vi.fn(async () => cache), match: vi.fn(async (k: string) => entries.get(k)) })

    const pdfRes = () => new Response('%PDF-1.4', { status: 200, headers: { 'content-type': 'application/pdf' } })
    const htmlRes = () => new Response('<!doctype html><title>Tandem</title>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
    const redirectedRes = () => Object.defineProperty(pdfRes(), 'redirected', { value: true })

    expect([isValidDocResponse(pdfRes()), isValidDocResponse(htmlRes()), isValidDocResponse(redirectedRes()), isValidDocResponse(new Response('no', { status: 404 })), isValidDocResponse(null)]).toEqual([true, false, false, false, false])

    for (const [k, bad] of [['/files/sample/poisoned.pdf', htmlRes()], ['/files/sample/redir.pdf', redirectedRes()]] as const) {
      entries.set(k, bad)
      expect(await hasSavedDoc(k)).toBe(false)
      expect(entries.has(k)).toBe(false)
    }

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    for (const [k, res] of [['/files/sample/html.pdf', htmlRes()], ['/files/sample/gate.pdf', redirectedRes()], ['/files/sample/missing.pdf', new Response('{}', { status: 404 })]] as const) {
      fetchMock.mockResolvedValueOnce(res)
      expect(await cacheDocFile(k)).toBe(false)
      expect(entries.has(k)).toBe(false)
    }

    entries.set('/files/sample/ticket.pdf', htmlRes())
    fetchMock.mockResolvedValueOnce(pdfRes())
    expect(await cacheDocFile('/files/sample/ticket.pdf')).toBe(true)
    expect(await hasSavedDoc('/files/sample/ticket.pdf')).toBe(true)
    expect(await entries.get('/files/sample/ticket.pdf')?.text()).toBe('%PDF-1.4')

    fetchMock.mockClear()
    expect(await cacheDocFile('/files/sample/ticket.pdf')).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports per-document offline status for cached, uncached, link-only, checking, and redacted docs', () => {
    const cached = new Set(['/files/sample/ticket.pdf'])
    expect(docOfflineStatus({ file: '/files/sample/ticket.pdf', link: '' }, cached)).toBe('cached')
    expect(docOfflineStatus({ file: '/files/sample/ticket.pdf', link: 'https://drive.google.com/file/d/1/view' }, cached)).toBe('cached')
    expect(docOfflineStatus({ file: '/files/sample/other.pdf', link: '' }, cached)).toBe('uncached')
    expect(docOfflineStatus({ file: '/files/sample/ticket.pdf', link: '' }, null)).toBe('checking')
    expect(docOfflineStatus({ file: '', link: 'https://drive.google.com/file/d/1/view' }, cached)).toBe('link-only')
    expect(docOfflineStatus({ file: '', link: '' }, cached)).toBe('none')
  })

  it('finds which uploaded document files are cached locally and notifies on new cache writes', async () => {
    expect(await savedDocFiles([{ file: '/files/sample/a.pdf' }])).toEqual(new Set())

    const entries = new Map<string, Response>()
    const cache = {
      match: vi.fn(async (key: string) => entries.get(key)),
      put: vi.fn(async (key: string, res: Response) => { entries.set(key, res) }),
      delete: vi.fn(async (key: string) => entries.delete(key)),
    }
    vi.stubGlobal('caches', { open: vi.fn(async () => cache), match: vi.fn(async (k: string) => entries.get(k)) })

    const pdfRes = () => new Response('%PDF-1.4', { status: 200, headers: { 'content-type': 'application/pdf' } })
    const htmlRes = () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })
    entries.set('/files/sample/a.pdf', pdfRes())
    entries.set('/files/sample/bad.pdf', htmlRes())

    const saved = await savedDocFiles([
      { file: '/files/sample/a.pdf' },
      { file: '/files/sample/a.pdf' },
      { file: '/files/sample/b.pdf' },
      { file: '/files/sample/bad.pdf' },
      { file: '', },
    ])
    expect(saved).toEqual(new Set(['/files/sample/a.pdf']))

    const listener = vi.fn()
    const off = onDocCacheChange(listener)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(pdfRes()))
    expect(await cacheDocFile('/files/sample/b.pdf')).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    off()
  })

  it('renders icon-only offline indicators on DocLinks only when opted in via cachedFiles', () => {
    const t = trip((raw) => {
      addRow(raw, 'Documents', { ID: 'dc-cached', Title: 'Boarding pass', Kind: 'Ticket', File: '/files/sample/pass.pdf' })
      addRow(raw, 'Documents', { ID: 'dc-uncached', Title: 'Hotel voucher', Kind: 'Confirmation', File: '/files/sample/hotel.pdf' })
    })
    const plain = renderToStaticMarkup(createElement(DocLinks, { docs: t.documents, onOpen: () => {} }))
    expect(plain).toContain('Boarding pass')
    expect(plain).not.toContain('Offline')
    expect(plain).not.toContain('Not saved')
    expect(plain).not.toContain('Needs signal')

    const html = renderToStaticMarkup(
      createElement(DocLinks, {
        docs: t.documents,
        onOpen: () => {},
        cachedFiles: new Set(['/files/sample/pass.pdf']),
      }),
    )
    expect(html).toContain('Boarding pass')
    expect(html).toContain('title="Offline"')
    expect(html).toContain('<span class="sr-only">Offline</span>')
    expect(html).toContain('Hotel voucher')
    expect(html).toContain('title="Not saved"')
    expect(html).toContain('<span class="sr-only">Not saved</span>')
    expect(html).toContain('Hotel Kyoto confirmation')
    expect(html).toContain('title="Needs signal"')
    expect(html).toContain('<span class="sr-only">Needs signal</span>')
  })
})
