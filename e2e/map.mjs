// Map home on a phone: modes, pins, the sheet, moving a pin and saving the map for no signal.
// Run: PORT=8796 WHO=Alex NOW=2027-04-12T00:00:00Z PLAN_NOW=2027-03-01T00:00:00Z node e2e/map.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const who = process.env.WHO ?? 'Alex'
const planNow = process.env.PLAN_NOW ?? '2027-03-01T00:00:00Z'
const tripNow = process.env.NOW ?? '2027-04-12T00:00:00Z'
const out = process.env.SHOTS ?? 'local/shots'
fs.mkdirSync(out, { recursive: true })
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const failures = []
page.on('pageerror', (e) => failures.push(e.message))
const cdp = await ctx.newCDPSession(page)
const swipe = async (x, from, to) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] })
  const steps = 10
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from + ((to - from) * i) / steps }] })
    await page.waitForTimeout(16)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
const mapReady = () => page.waitForFunction(() => window.tandemMap?.getSource('pins') && window.tandemMap.areTilesLoaded(), null, { timeout: 30000 })
const sheetTop = async () => (await page.locator('[data-sheet-header]').boundingBox()).y

await page.goto(`${base}/?debug&now=${planNow}`)
await page.getByRole('button', { name: who }).click()
await mapReady()
await page.waitForTimeout(1200)
const tabs = await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents()
check('one tab bar, with the map as the Trip tab', ['Trip', 'Plan', 'To do', 'Wallet', 'Money'].every((t) => tabs.includes(t)), tabs.join(','))
check('before the trip it opens on a day sheet', await page.locator('[data-sheet-header]').getByRole('button', { name: 'Next day' }).isVisible())
await page.screenshot({ path: `${out}/map-plan.png` })

const peekTop = await sheetTop()
await swipe(195, peekTop + 12, peekTop - 340)
await page.waitForTimeout(700)
const halfTop = await sheetTop()
check('dragging the sheet up lifts it', halfTop < peekTop - 200, `${Math.round(peekTop)} to ${Math.round(halfTop)}`)

await page.locator('[data-sheet-header]').getByRole('button', { name: 'Next day' }).click()
const shown = await page.locator('[data-sheet-header]').getByText(/^Day \d+ · /).first().textContent()
await page.reload()
await page.locator('[data-sheet-header]').getByText(/^Day \d+ · /).first().waitFor()
check('before the trip it reopens on the day you left', (await page.locator('[data-sheet-header]').getByText(/^Day \d+ · /).first().textContent()) === shown, shown)

await page.goto(`${base}/?debug&now=${tripNow}#Map`)
await mapReady()
await page.waitForTimeout(1200)
check('during the trip it opens on today', await page.locator('[data-sheet-header]').getByRole('button', { name: 'Back to today' }).count() === 0)
await page.screenshot({ path: `${out}/map-trip.png` })

// A pin that is really drawn and not under the sheet or a button: querySourceFeatures also returns
// pins the layer filters hide or that sit under the day sheet, which made this step fail.
const projected = await page.evaluate(() => {
  const m = window.tandemMap
  const box = m.getContainer().getBoundingClientRect()
  const canvas = m.getCanvas()
  for (const f of m.queryRenderedFeatures({ layers: ['pins', 'stays'] })) {
    const p = m.project(f.geometry.coordinates)
    const x = p.x + box.x, y = p.y + box.y
    if (document.elementFromPoint(x, y) === canvas) return { x, y, name: f.properties.name, place: f.properties.id }
  }
  return null
})
check('a pin is drawn where it can be tapped', !!projected)
await page.touchscreen.tap(projected.x, projected.y)
const card = page.getByRole('dialog', { name: projected.name })
await card.waitFor({ timeout: 4000 })
check('tapping a pin opens that place', true, projected.name)
await page.waitForTimeout(400)
await page.screenshot({ path: `${out}/map-place.png` })
await card.getByRole('button', { name: 'Move pin' }).first().click()
await page.getByRole('button', { name: 'Save here' }).waitFor()
await page.waitForTimeout(1200)
await page.screenshot({ path: `${out}/map-move.png` })
await page.getByRole('button', { name: 'Cancel' }).click()

await page.goto(`${base}/?debug&now=${tripNow}#Map`)
await mapReady()
await page.getByRole('button', { name: 'Save map offline' }).click()
await page.getByRole('button', { name: 'Save full map to this phone' }).click()
await page.getByRole('button', { name: 'Offline map saved' }).waitFor({ timeout: 120000 })
check('saving the map finishes', true)
await page.reload()
await page.waitForFunction(() => navigator.serviceWorker.controller)
await page.reload()
await mapReady()
await ctx.setOffline(true)
await page.reload()
await mapReady()
await page.evaluate(() => window.tandemMap.jumpTo({ center: [168.66, -45.03], zoom: 14 }))
await mapReady()
await page.waitForTimeout(1000)
const roads = await page.evaluate(() => window.tandemMap.queryRenderedFeatures().filter((f) => f.sourceLayer === 'roads').length)
check('with no signal the saved map still draws roads', roads > 0, `${roads} road pieces`)
await page.screenshot({ path: `${out}/map-offline.png` })
await ctx.setOffline(false)

check('no page errors', failures.length === 0, failures.slice(0, 3).join(' | '))
await browser.close()
