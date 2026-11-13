// Plan cards: expanded by default (rows spaced by the clock, free time between plans), compact from
// the profile, and the choice stays after a reload. Run with: sh scripts/e2e.sh expanded
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
await page.getByRole('button', { name: 'Alex' }).click()
await page.getByRole('button', { name: /^Day 2,/ }).first().click()
await page.waitForTimeout(800)
const day = page.getByRole('region', { name: 'Day 2' })
const rowHeight = (name) => day.getByRole('listitem').filter({ hasText: name }).first().evaluate((el) => el.getBoundingClientRect().height)
check('expanded is the default: free time shows between plans', await day.getByText(/\d+h( \d+m)? free|\d+m free/).first().isVisible())
const tall = await rowHeight('Fushimi Inari')
check('a three-hour plan is a tall row', tall > 100, String(Math.round(tall)))
check('the colour key shows with expanded cards', (await page.getByText('Adventure', { exact: true }).locator('visible=true').count()) > 0)

await page.getByRole('button', { name: 'Profile' }).first().click()
await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Compact' }).click()
await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Close' }).click()
await page.waitForTimeout(800)
check('compact brings back the plain list', !(await day.getByText(/ free$/).count()) && (await rowHeight('Fushimi Inari')) < 80)
await page.reload()
await page.getByRole('button', { name: /^Day 2,/ }).first().click()
await page.waitForTimeout(800)
check('the choice stays after a reload', !(await page.getByRole('region', { name: 'Day 2' }).getByText(/ free$/).count()))
await page.getByRole('button', { name: 'Profile' }).first().click()
check('the profile shows Compact as chosen', (await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Compact' }).getAttribute('aria-pressed')) === 'true')
check('no page errors', !errors.length, errors.join(' | '))
await browser.close()
