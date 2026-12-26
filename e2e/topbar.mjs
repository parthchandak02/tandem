// The top-right buttons are the same on every screen and never sit on anything. Parth, 25 Nov 2026: the Plan/Trip pill was too tall and, zoomed in, covered the tops
// of the day tiles. The bar is one 44 px row, the same as each screen's title row, so every
// screen is checked at phone, tablet, laptop and zoomed-in widths, on every tab.
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const browser = await chromium.launch()
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++ }

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: scheme, timezoneId: 'America/Los_Angeles' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Map`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `local/shots/topbar-${scheme}.png`, clip: { x: 0, y: 0, width: 390, height: 120 } })
  await ctx.close()
}

// Everything the bar overlaps: visible buttons, links and text outside the bar. The map canvas is
// fine to float over; its own controls are not.
const overlaps = () => {
  const bar = document.querySelector('button[aria-label="Search"]').parentElement
  const b = bar.getBoundingClientRect()
  const hits = []
  for (const el of document.querySelectorAll('button, a, [role="button"], h1, h2, p, img')) {
    if (bar.contains(el) || el.closest('canvas, .maplibregl-canvas-container, [aria-hidden="true"]')) continue
    const s = getComputedStyle(el)
    if (s.visibility === 'hidden' || +s.opacity === 0) continue
    if (el.tagName === 'IMG' && !el.closest('button, a')) continue // photos behind a header are fine
    // Text blocks span the row but keep the bar's width free: measure the words, not the box.
    let rects = [el.getBoundingClientRect()]
    if (/^(P|H1|H2)$/.test(el.tagName)) { const range = document.createRange(); range.selectNodeContents(el)
      // Truncated text (…) still reports its hidden part; keep only what shows inside the padding.
      const box = el.getBoundingClientRect(), right = box.right - parseFloat(getComputedStyle(el).paddingRight)
      rects = [...range.getClientRects()].map((r) => DOMRect.fromRect({ x: r.left, y: r.top, width: Math.min(r.right, right) - r.left, height: r.height }))
    }
    // What a list has scrolled out of its own box isn't on screen.
    const clip = el.closest('.scroller')?.getBoundingClientRect()
    if (clip) rects = rects.map((r) => { const top = Math.max(r.top, clip.top); return DOMRect.fromRect({ x: r.left, y: top, width: r.width, height: Math.max(r.bottom - top, 0) }) })
    const hit = rects.some((r) => r.width >= 2 && r.height >= 2 && Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1)
    if (hit) hits.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}"`)
  }
  return { hits: [...new Set(hits)].slice(0, 5), height: document.querySelector('button[aria-label="Search"]').getBoundingClientRect().height }
}
for (const width of [390, 820, 1100, 1440]) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: 'dark', timezoneId: 'America/Los_Angeles' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Map`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.waitForTimeout(1500)
  {
    for (const hash of ['#Map', '#Plan', '#Bookings', '#Bookings/Booked', '#Lists', '#Lists/Packing', '#Lists/Clothes', '#Money']) {
      await page.evaluate((h) => { location.hash = h }, hash)
      await page.waitForTimeout(900)
      // Scrolled halfway too: a long list must never slide under the buttons.
      await page.evaluate(() => { for (const el of document.querySelectorAll('main .scroller, main.scroller')) el.scrollTop = 180 })
      await page.waitForTimeout(150)
      const { hits, height } = await page.evaluate(overlaps)
      check(hits.length === 0, `${width}px ${hash}: top bar covers nothing${hits.length ? ` (covers ${hits.join(', ')})` : ''}`)
      check(Math.round(height) === 44, `${width}px ${hash}: top buttons are ${Math.round(height)} px tall, one 44 px row`)
    }
  }
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `local/shots/topbar-plan-${width}.png`, clip: { x: 0, y: 0, width, height: 200 } })
  await ctx.close()
}
await browser.close()
if (failed) { console.log(`${failed} failed`); process.exit(1) }
