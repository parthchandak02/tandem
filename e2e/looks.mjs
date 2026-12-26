// Screenshots of the main screens for a design review, phone and wide, light and dark.
import { chromium } from 'playwright'
import fs from 'node:fs'
const base = `http://127.0.0.1:${process.env.PORT}`
const out = process.env.OUT ?? 'local/shots/fonts/after'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const shots = [
  ['wide-plan-dark', { width: 1280, height: 860 }, 'dark', '2027-03-01T18:00:00Z', '#Plan'],
  ['phone-plan-dark', { width: 390, height: 844 }, 'dark', '2027-03-01T18:00:00Z', '#Plan'],
  ['phone-tobook-light', { width: 390, height: 844 }, 'light', '2027-03-01T18:00:00Z', '#Bookings'],
  ['phone-map-dark', { width: 390, height: 844 }, 'dark', '2027-03-01T18:00:00Z', '#Map'],
  ['phone-today-light', { width: 390, height: 844 }, 'light', '2027-04-12T00:00:00Z', '#Map'],
  ['phone-money-light', { width: 390, height: 844 }, 'light', '2027-03-01T18:00:00Z', '#Money'],
  ['phone-money-dark', { width: 390, height: 844 }, 'dark', '2027-03-01T18:00:00Z', '#Money'],
  ['phone-lists-light', { width: 390, height: 844 }, 'light', '2027-03-01T18:00:00Z', '#Lists'],
  ['phone-clothes-light', { width: 390, height: 844 }, 'light', '2027-03-01T18:00:00Z', '#Lists/Clothes'],
  ['phone-packing-light', { width: 390, height: 844 }, 'light', '2027-03-01T18:00:00Z', '#Lists/Packing'],
  ['phone-packing-dark', { width: 390, height: 844 }, 'dark', '2027-03-01T18:00:00Z', '#Lists/Packing'],
  ['wide-clothes-light', { width: 1280, height: 860 }, 'light', '2027-03-01T18:00:00Z', '#Lists/Clothes'],
  ['phone-menu-light', { width: 390, height: 844 }, 'light', '2027-03-01T18:00:00Z', '#Plan'],
  ['phone-menu-dark', { width: 390, height: 844 }, 'dark', '2027-03-01T18:00:00Z', '#Plan'],
  ['wide-menu-light', { width: 1280, height: 860 }, 'light', '2027-03-01T18:00:00Z', '#Plan'],
  ['wide-menu-dark', { width: 1280, height: 860 }, 'dark', '2027-03-01T18:00:00Z', '#Plan'],
]
for (const [name, viewport, scheme, now, hash] of shots) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: scheme, timezoneId: 'America/Los_Angeles' })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=${now}${hash}`)
  await page.getByRole('button', { name: 'Alex' }).click()
  if (name.includes('-menu-')) {
    await page.getByRole('button', { name: /^Menu/ }).first().click()
    await page.getByRole('dialog', { name: 'Menu' }).waitFor()
    await page.waitForTimeout(800)
  } else {
    await page.waitForTimeout(2500)
  }
  await page.screenshot({ path: `${out}/${name}.png` })
  if (name === 'phone-money-dark') {
    await page.screenshot({ path: `${out}/phone-money-dark-open.png`, fullPage: true })
    await page.getByRole('radio', { name: 'By day' }).click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${out}/phone-money-dark-days.png`, fullPage: true })
  }
  if (name === 'phone-money-light') {
    await page.getByRole('button', { name: 'Log spending' }).click()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${out}/phone-log-spending-light.png` })
    await page.getByRole('radiogroup', { name: 'What to add' }).getByRole('radio').first().click()
    await page.getByRole('button', { name: /^Day:/ }).click()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${out}/phone-day-list-light.png` })
  }
  if (name === 'phone-tobook-light') {
    await page.getByRole('button', { name: /Book next, one at a time/ }).click()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${out}/phone-book-next-light.png` })
  }
  await ctx.close()
}
await browser.close()
console.log('PASS  screenshots saved')
