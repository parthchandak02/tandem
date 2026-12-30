// The date bar and day headers (Parth, 25 Nov 2026; drawings 16 Dec 2026): a date bar on top, a
// header with the day's drawing, "8 · SAT" pill, where and what, the day you're on lifted. The
// date tile alone is ringed: a card never flashes a ring as you jump to it (Parth, 30 Dec 2026).
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const browser = await chromium.launch()
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++ }

for (const [width, height, scheme] of [[390, 844, 'light'], [1024, 768, 'dark'], [1440, 900, 'dark']]) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, timezoneId: 'America/Los_Angeles' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.evaluate(() => { location.hash = 'Plan' })
  await page.waitForTimeout(1200)

  const tile = page.getByRole('button', { name: /^Day 2, / }).first()
  const fits = await tile.evaluate((el) => [...el.querySelectorAll('span')].every((s) => s.scrollWidth <= s.clientWidth + 1))
  check(fits, `${width}px: nothing in a tile is cut off`)

  await tile.click()
  await page.waitForTimeout(150)
  // Every width (Parth, 16 Dec 2026): a date bar on top, and each day opens with its own header:
  // a drawing, the "2 · MON 12 APR" pill (the only date), then the area over a short title.
  const head = page.locator('section[aria-label="Day 2"] [data-day-card]')
  const band = await head.locator('span').filter({ hasText: /^\d+ · [A-Z]{3} \d+ [A-Z]{3}$/ }).first().textContent()
  check(/^2 · [A-Z]{3} \d+ [A-Z]{3}$/.test(band.trim()), `${width}px: the day pill reads like "2 · MON 12 APR" (${band.trim()})`)
  const pill = await head.locator('span').filter({ hasText: /^\d+ · [A-Z]{3} \d+ [A-Z]{3}$/ }).first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)
  check(parseFloat(pill) >= 9, `${width}px: the day band is a rounded pill (${pill})`)
  const pic = await head.locator('img').first().evaluate((img) => ({ src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0 }))
  check(/svg/.test(pic.src) && pic.ok, `${width}px: the header shows the day's drawing (${pic.src.slice(0, 40)})`)
  check(/Kyoto/.test(await head.textContent()) && /Temples/.test(await head.locator('h1').textContent()), `${width}px: the header says where (Kyoto) and what (Temples and tofu)`)
  const look = await page.evaluate(async () => {
    const card = (n) => document.querySelector(`section[aria-label="Day ${n}"] [data-day-card]`)
    const rings = new Set()
    document.querySelector('button[aria-label^="Day 3, "]').click()
    const end = performance.now() + 1600
    while (performance.now() < end) {
      for (const n of [2, 3]) for (const el of [card(n), ...card(n).querySelectorAll('*')]) if (getComputedStyle(el).boxShadow.includes('inset')) rings.add(`Day ${n} ${el.className}`)
      await new Promise(requestAnimationFrame)
    }
    document.querySelector('button[aria-label^="Day 2, "]').click()
    const tile = getComputedStyle(document.querySelector('button[aria-label^="Day 2, "]'))
    return { rings: [...rings], corners: tile.borderTopLeftRadius === getComputedStyle(card(2)).borderTopLeftRadius }
  })
  await page.waitForTimeout(1200)
  check(!look.rings.length, `${width}px: jumping to a day never rings its card (${look.rings.join(', ')})`)
  check(await page.getByRole('button', { name: /^Day 2, / }).first().evaluate((t) => getComputedStyle(t).boxShadow.includes('inset')), `${width}px: the date tile carries the ring`)
  check(look.corners, `${width}px: strip tiles have the same corners as the day cards`)
  check(await page.evaluate(() => document.querySelector('section[aria-label="Day 2"] [data-day-card]')?.hasAttribute('data-active')), `${width}px: Day 2's card is the lifted one`)
  check(await page.locator('section[aria-label="Day 2"] [data-day-card] h1').evaluate((h) => h.scrollHeight <= h.clientHeight + 1), `${width}px: Day 2's title is not cut off`)
  // Each plan's icon takes its mix colour, the same colour as that mix's hours on the day bar.
  const tints = await page.evaluate(() => {
    const sec = document.querySelector('section[aria-label="Day 2"]')
    const words = [...sec.querySelectorAll('span[style*="color"]')].filter((s) => /h (travel|adventure|explore|relax)$/.test(s.textContent.trim())).map((s) => getComputedStyle(s).color)
    const icons = [...sec.querySelectorAll('button[aria-label^="Mark"] > span[style*="color"]')].map((s) => getComputedStyle(s).color)
    return { words, icons, matched: icons.length > 0 && icons.every((c) => words.includes(c)) }
  })
  check(tints.matched, `${width}px: plan icons use their mix colour from the day bar (${tints.icons.length} icons, ${tints.words.length} mixes)`)
  await page.screenshot({ path: `local/shots/daystrip-${width}-${scheme}.png` })
  await ctx.close()
}
await browser.close()
if (failed) { console.log(`${failed} failed`); process.exit(1) }
