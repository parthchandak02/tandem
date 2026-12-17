// Screenshots of search for a design review: empty, recent and results, phone and wide, light and dark.
// Run with: OUT=local/shots/search sh scripts/e2e.sh search-looks
import { chromium } from 'playwright'
import fs from 'node:fs'
const base = `http://127.0.0.1:${process.env.PORT}`
const out = process.env.OUT ?? 'local/shots/search'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
for (const [size, viewport] of [['phone', { width: 390, height: 844 }], ['wide', { width: 1280, height: 860 }]]) {
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: scheme, timezoneId: 'America/Los_Angeles' })
    await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
    await ctx.route('https://photon.komoot.io/**', (r) => r.fulfill({ json: { features: [] } }))
    const page = await ctx.newPage()
    await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
    await page.getByRole('button', { name: 'Alex' }).click()
    await page.waitForTimeout(1500)
    const open = async () => { await page.getByRole('button', { name: 'Search', exact: true }).first().click(); await page.waitForTimeout(500) }
    await open()
    await page.screenshot({ path: `${out}/${size}-${scheme}-empty.png` })
    await page.getByLabel('Search this trip').fill('kyoto')
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${out}/${size}-${scheme}-results.png` })
    await page.getByLabel('Search this trip').fill('zzqx')
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${out}/${size}-${scheme}-none.png` })
    await page.getByLabel('Search this trip').fill('kyoto')
    await page.keyboard.press('Enter'); await page.waitForTimeout(600)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    await open()
    await page.screenshot({ path: `${out}/${size}-${scheme}-recent.png` })
    await ctx.close()
  }
}
await browser.close()
