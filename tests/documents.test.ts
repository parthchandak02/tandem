import { describe, expect, it } from 'vitest'
import { docsFor, previewUrl } from '../shared/documents'
import { trip } from './helpers'

describe('documents', () => {
  it('shows Google Drive and Docs files inside the app', () => {
    expect(previewUrl('https://drive.google.com/file/d/1AbC-d_9/view?usp=sharing')).toBe('https://drive.google.com/file/d/1AbC-d_9/preview')
    expect(previewUrl('https://drive.google.com/open?id=1AbC')).toBe('https://drive.google.com/file/d/1AbC/preview')
    expect(previewUrl('https://docs.google.com/document/d/XyZ/edit')).toBe('https://docs.google.com/document/d/XyZ/preview')
    expect(previewUrl('https://www.booking.com/confirmation')).toBeNull()
    expect(previewUrl('not a link')).toBeNull()
  })

  it('finds the documents linked to a booking', () => {
    expect(docsFor(trip(), 'bk-0003').map((d) => d.title)).toEqual(['Hotel Kyoto confirmation'])
    expect(docsFor(trip(), 'bk-0001')).toEqual([])
  })
})
