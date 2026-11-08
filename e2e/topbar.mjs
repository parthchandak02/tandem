// The top-right buttons: frosted glass, sharp icons, in light and dark.
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const browser = await chromium.launch()
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: scheme, timezoneId: 'America/Los_Angeles' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Map`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `local/shots/topbar-${scheme}.png`, clip: { x: 0, y: 0, width: 390, height: 120 } })
  const bg = await page.getByRole('button', { name: 'Search' }).evaluate((el) => getComputedStyle(el, '::before').backdropFilter)
  console.log(`${bg.includes('blur') ? 'PASS' : 'FAIL'}  ${scheme}: the glass blur sits behind the button (${bg})`)
}
await browser.close()
