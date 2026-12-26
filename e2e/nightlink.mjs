// A night's row opens Stays at that night's own options, lit up once (Parth, 26 Nov 2026).
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const browser = await chromium.launch()
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++ }
for (const [width, height] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: 'dark' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.waitForTimeout(1200)
  // The last night that has a stay, so the target is far down the Stays list.
  const target = await page.evaluate(async () => {
    const doc = await (await fetch(`/api/trips/sample`)).json()
    const days = doc.tabs.Days.filter((d) => d['Night at'] && d['Night at'] !== 'Transit')
    const d = days.at(-1)
    return { day: Number(String(d.Day).replace(/\D/g, '')), stay: d['Night at'] }
  })
  await page.getByRole('button', { name: new RegExp(`^Day ${target.day}, `) }).first().click()
  await page.waitForTimeout(800)
  await page.locator(`section[aria-label="Day ${target.day}"] li`).filter({ hasText: 'Night' }).last().locator('button, a').first().click()
  await page.waitForTimeout(1500)
  check(await page.evaluate(() => location.hash) === `#Bookings/ToBook/${target.stay}`, `${width}px: the night opens Bookings at its own stay (${target.stay})`)
  const g = await page.evaluate((id) => {
    const el = document.querySelector(`[data-row="${id}"]`)
    const r = el?.getBoundingClientRect()
    return el ? { lit: el.classList.contains('found'), onScreen: r.top >= 0 && r.top < innerHeight * 0.6 } : null
  }, target.stay)
  check(g?.onScreen, `${width}px: that night's options are scrolled into view`)
  check(g?.lit, `${width}px: and lit up once`)
  await page.screenshot({ path: `local/shots/nightlink-${width}.png` })
  await ctx.close()
}
await browser.close()
if (failed) { console.log(`${failed} failed`); process.exit(1) }
