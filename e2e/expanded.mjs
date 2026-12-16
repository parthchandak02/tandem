// Plan cards: compact by default; expanded (rows spaced by the clock, free time between plans) is
// a choice in the profile, and the choice stays after a reload. Run with: sh scripts/e2e.sh expanded
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
const openDay2 = async () => {
  await page.getByRole('button', { name: /^Day 2,/ }).first().click()
  await page.waitForTimeout(800)
  return page.getByRole('region', { name: 'Day 2' })
}
const rowHeight = (day, name) => day.getByRole('listitem').filter({ hasText: name }).first().evaluate((el) => el.getBoundingClientRect().height)
const free = (day) => day.getByText(/^\d+h( \d+m)? free$|^\d+m free$/).count()
const pick = async (style) => {
  await page.getByRole('button', { name: 'Profile' }).first().click()
  await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: style }).click()
  await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Close' }).click()
  await page.waitForTimeout(800)
}

await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
await page.getByRole('button', { name: 'Alex' }).click()
let day = await openDay2()
check('compact is the default: a plain list with no free-time gaps', (await free(day)) === 0 && (await rowHeight(day, 'Fushimi Inari')) < 80)

await pick('Expanded')
check('expanded spaces plans by the clock, with free time between them', (await free(day)) > 0 && (await rowHeight(day, 'Fushimi Inari')) > 100)
// The key lives behind the four-circle button at the top (Parth, 16 Dec 2026); with expanded cards it adds the colours.
await page.getByRole('button', { name: 'Key' }).click()
check('the colour key shows with expanded cards', (await page.getByText('Adventure', { exact: true }).locator('visible=true').count()) > 0)
await page.getByRole('button', { name: 'Key' }).click()
await page.reload()
day = await openDay2()
check('the choice stays after a reload', (await free(day)) > 0)
await page.getByRole('button', { name: 'Profile' }).first().click()
const expanded = page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Expanded' })
check('the profile shows Expanded as chosen, its preview stretched', (await expanded.getAttribute('aria-pressed')) === 'true' && (await expanded.locator('.bar').nth(1).evaluate((el) => el.getBoundingClientRect().height)) > 10)
await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Close' }).click()
await page.waitForTimeout(400)
await pick('Compact')
check('compact brings the plain list back', (await free(day)) === 0)
check('no page errors', !errors.length, errors.join(' | '))
await browser.close()
