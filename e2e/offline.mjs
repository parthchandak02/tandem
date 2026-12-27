// Airplane-mode test against a throwaway server. Run: PORT=8796 node e2e/offline.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const now = '?now=2027-04-12T00:00:00Z' // 09:00 in Kyoto, Day 2
const out = process.env.SHOTS ?? 'local/shots'
fs.mkdirSync(out, { recursive: true })
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1 }

const browser = await chromium.launch()
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const ctx = await browser.newContext({ ...phone, colorScheme: 'light' })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

await page.goto(base + now + "#Map")
await page.getByRole('button', { name: 'Alex' }).click()
await page.locator('[data-sheet-header]').getByText(/^Day 2 · /).waitFor()
await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active))
await page.waitForTimeout(800)
await page.reload()
await page.locator('[data-sheet-header]').getByText(/^Day 2 · /).waitFor()
await page.screenshot({ path: `${out}/today-light.png` })

await page.getByRole('button', { name: /Fushimi Inari/ }).first().click()
await page.getByRole('dialog').waitFor()
await page.screenshot({ path: `${out}/sheet-light.png` })
await page.getByRole('article', { name: /Fushimi Inari/ }).getByRole('button', { name: 'Mark done', exact: true }).click()
await page.keyboard.press('Escape')
const api = async () => (await fetch(`${base}/api/trips/sample`)).json()
const row = (d, id) => d.tabs.Itinerary.find((r) => r.ID === id)
// The tick is sent in the background, so give it a few seconds to arrive.
let d = await api()
for (let i = 0; i < 25 && row(d, 'it-0004').Done !== 'TRUE'; i++) {
  await page.waitForTimeout(200)
  d = await api()
}
check('online tick reached the database', row(d, 'it-0004').Done === 'TRUE')
check('edit is stamped with the name picked on this phone', row(d, 'it-0004')['Updated by'] === 'Alex')

// Let the first tick leave the phone's queue before cutting the network, so only the next one waits.
await page.getByText(/to send/).waitFor({ state: 'hidden' })
await ctx.setOffline(true)
await page.reload()
await page.locator('[data-sheet-header]').getByText(/^Day 2 · /).waitFor()
check('reloads with no network, from the phone copy', true)
// The riverside stroll is optional, so tick the next plan on the timeline instead.
await page.evaluate(() => { location.hash = 'Plan' })
await page.getByRole('region', { name: 'Day 2' }).getByRole('button', { name: /Mark done: Tea ceremony in Gion/ }).click()
await page.getByText('Offline').waitFor()
await page.getByText('1 to send').waitFor()
await page.screenshot({ path: `${out}/today-offline.png` })
// The calendar file is built on the phone, so it saves with no signal.
await page.getByRole('button', { name: /^Menu/ }).first().click()
const menu = page.getByRole('dialog', { name: 'Menu' })
await menu.getByRole('button', { name: /^(Calendar|Trips)/ }).click()
const [download] = await Promise.all([page.waitForEvent('download'), menu.getByRole('button', { name: 'Add to calendar' }).click()])
const ics = fs.readFileSync(await download.path(), 'utf8')
check('calendar file saves offline', download.suggestedFilename().endsWith('.ics') && ics.startsWith('BEGIN:VCALENDAR') && ics.includes('SUMMARY:ZZ101 SEA to KIX'))
check('calendar save says what it did', await menu.getByText(/Saved \d+ events/).isVisible())
await menu.getByRole('button', { name: 'Close' }).click()
d = await api()
check('offline tick has not reached the database yet', row(d, 'it-0005').Done !== 'TRUE')

await ctx.setOffline(false)
await page.evaluate(() => window.dispatchEvent(new Event('online')))
await page.waitForTimeout(1200)
d = await api()
check('offline tick synced after reconnecting', row(d, 'it-0005').Done === 'TRUE')
check('no page errors', errors.length === 0)
if (errors.length) console.log(errors)
await ctx.close()

const dark = await browser.newContext({ ...phone, colorScheme: 'dark' })
await dark.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const p2 = await dark.newPage()
await p2.goto(base + now + "#Map")
await p2.getByRole('button', { name: 'Sam' }).click()
await p2.locator('[data-sheet-header]').getByText(/^Day 2 · /).waitFor()
await p2.screenshot({ path: `${out}/today-dark.png` })
await browser.close()
