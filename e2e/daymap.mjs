// A day's own map on the Plan (Parth, 25 Nov 2026: the map drawer, closed until opened, kept
// open per phone, a live map that works with no signal, Big map opens the Map tab on that day).
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const browser = await chromium.launch()
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++ }

for (const [width, height, scheme] of [[390, 844, 'light'], [1440, 900, 'dark']]) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, timezoneId: 'America/Los_Angeles' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Plan' }).click()
  await page.evaluate(() => { location.hash = 'Plan' })
  await page.waitForTimeout(1200)
  const button = page.getByRole('button', { name: 'Map of Day 1' })
  check(await button.getAttribute('aria-pressed') === 'false', `${width}px: Day 1's map starts closed`)
  check(await page.locator('[data-day-map]').count() === 0, `${width}px: no day map is drawn until opened`)
  await button.click()
  const map = page.locator('[data-day-map="1"]')
  await map.locator('canvas').waitFor({ timeout: 15000 })
  await page.waitForTimeout(2500)
  check(await button.getAttribute('aria-pressed') === 'true', `${width}px: the Map button shows it is open`)
  const box = await map.boundingBox()
  check(box && box.height >= 200 && box.width >= 250, `${width}px: the map is a real size (${Math.round(box?.width)}x${Math.round(box?.height)})`)
  await page.screenshot({ path: `local/shots/daymap-${width}-${scheme}.png` })

  await page.reload()
  await page.waitForTimeout(1500)
  check(await page.getByRole('button', { name: 'Map of Day 1' }).getAttribute('aria-pressed') === 'true', `${width}px: an opened map stays open after a reload`)
  // The Plan reopens on another day; a day map only draws once its day is on screen.
  await page.getByRole('button', { name: /^Day 1, / }).first().click()
  await page.locator('[data-day-map="1"] canvas').waitFor({ timeout: 15000 })

  await page.locator('[data-day-map="1"]').getByRole('button', { name: 'Big map' }).click()
  await page.waitForTimeout(1500)
  check(await page.evaluate(() => location.hash) === '#Map', `${width}px: Big map opens the Map tab`)
  if (width > 1000) {
    const chip = page.locator('button[aria-label^="Day 1, "]').first()
    check(await chip.getAttribute('aria-pressed') === 'true', `${width}px: the Map tab is on Day 1`)
  }
  await page.evaluate(() => { location.hash = 'Plan' })
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Map of Day 1' }).click()
  await page.reload()
  await page.waitForTimeout(1500)
  check(await page.getByRole('button', { name: 'Map of Day 1' }).getAttribute('aria-pressed') === 'false', `${width}px: a closed map stays closed`)
  check(errors.length === 0, `${width}px: no page errors${errors.length ? ` (${errors[0]})` : ''}`)
  await ctx.close()
}
await browser.close()
if (failed) { console.log(`${failed} failed`); process.exit(1) }
