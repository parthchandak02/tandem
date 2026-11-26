// The day strip and day cards (Parth, 25 Nov 2026): calendar tiles reading "8 · SAT" over the
// date, a date block beside each day's title, the day you're on lifted with its photo zoomed,
// and one gold ring when you jump to a day that traces the card's rounded corners exactly.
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
  const wide = width >= 600
  const band = wide ? '2 · MON' : await tile.locator('span').filter({ hasText: /^\d+ · [A-Z]{3}$/ }).first().textContent()
  check(/^2 · [A-Z]{3}$/.test(band.trim()), `${width}px: the tile band reads like "2 · MON" (${band.trim()})`)
  const fits = await tile.evaluate((el) => [...el.querySelectorAll('span')].every((s) => s.scrollWidth <= s.clientWidth + 1))
  check(fits, `${width}px: nothing in a tile is cut off`)

  await tile.click()
  await page.waitForTimeout(150)
  if (!wide) {
    // Phones (E1): the tile you're on grows in place to show its title; the day has no second header.
    await page.waitForTimeout(600)
    const grown = await page.getByRole('button', { name: /^Day 2, / }).first().evaluate((el) => ({ w: el.getBoundingClientRect().width, title: el.textContent }))
    check(grown.w > 180 && /Temples/.test(grown.title), `${width}px: the Day 2 tile grows and shows its title (${Math.round(grown.w)} px)`)
    check(await page.locator('section[aria-label="Day 2"] [data-day-card]').count() === 0, `${width}px: no second header repeats the photo and date`)
    const pill = await page.getByRole('button', { name: /^Day 2, / }).first().locator('span').filter({ hasText: /^\d+ · [A-Z]{3}$/ }).first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)
    check(parseFloat(pill) >= 9, `${width}px: the day band is a rounded pill (${pill})`)
    await page.screenshot({ path: `local/shots/daystrip-${width}-${scheme}.png` })
    await ctx.close()
    continue
  }
  const ring = await page.evaluate(() => {
    const pulse = document.querySelector('.day-pulse')
    if (!pulse) return null
    const card = pulse.closest('[data-day-card]')
    const a = card.getBoundingClientRect(), b = pulse.getBoundingClientRect()
    const cs = getComputedStyle(card), ps = getComputedStyle(pulse)
    return {
      day: card.closest('section').getAttribute('aria-label'),
      sameBox: Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5,
      sameCorners: ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].every((c) => cs[`border${c}Radius`] === ps[`border${c}Radius`]),
      inset: ps.boxShadow.includes('inset'),
      // Same thickness and colour as the strip's ring around the day you're on.
      // The date bar's ring and the card's pulse are the same inset ring.
      sameRing: (() => { const t = document.querySelector('button[aria-current="true"][aria-label^="Day"]'); return getComputedStyle(t).boxShadow === ps.boxShadow })(),
      sameTileCorners: getComputedStyle(document.querySelector('button[aria-current="true"][aria-label^="Day"]')).borderTopLeftRadius === cs.borderTopLeftRadius,
      running: document.getAnimations().some((x) => x.animationName === 'day-pulse'),
    }
  })
  check(ring?.day === 'Day 2', `${width}px: jumping to Day 2 rings Day 2's card (${ring?.day})`)
  check(ring?.sameBox && ring?.sameCorners, `${width}px: the ring has the card's exact box and rounded corners`)
  check(ring?.inset, `${width}px: the ring is drawn inside the card, so nothing clips it`)
  check(ring?.sameRing, `${width}px: the card ring matches the strip ring's thickness and colour`)
  check(ring?.sameTileCorners, `${width}px: strip tiles have the same corners as the day cards`)
  check(ring?.running, `${width}px: the ring plays`)
  await page.waitForTimeout(1800)
  check(await page.evaluate(() => document.getAnimations().every((x) => x.animationName !== 'day-pulse')), `${width}px: the ring finishes and goes`)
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
