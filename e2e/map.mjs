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
check('opens in Plan mode before the trip', await page.getByRole('button', { name: 'Plan', exact: true }).first().getAttribute('aria-pressed') === 'true')
check('Plan mode shows every screen, Wallet too', await page.getByRole('link', { name: 'Money' }).isVisible() && await page.getByRole('link', { name: 'Wallet' }).isVisible())
await page.screenshot({ path: `${out}/map-plan.png` })

const peekTop = await sheetTop()
await swipe(195, peekTop + 12, peekTop - 340)
await page.waitForTimeout(700)
const halfTop = await sheetTop()
check('dragging the sheet up lifts it', halfTop < peekTop - 200, `${Math.round(peekTop)} to ${Math.round(halfTop)}`)

const body = page.locator('[data-sheet-body]')
await body.evaluate((el) => {
  const card = el.querySelectorAll('[data-day]')[3]
  el.scrollTop += card.getBoundingClientRect().top - el.getBoundingClientRect().top - 20
})
await page.waitForFunction(() => document.querySelector('button[aria-pressed="true"][aria-label^="Day 3"]'), null, { timeout: 4000 })
check('scrolling the days moves the map to that day', true)
await page.waitForTimeout(1300)
await page.screenshot({ path: `${out}/map-journey.png` })

await page.getByRole('button', { name: 'Trip', exact: true }).click()
await page.locator('[data-sheet-header]').getByRole('button', { name: 'Next day' }).waitFor()
check('the switch flips to Trip mode, with no tab bar', !(await page.getByRole('navigation', { name: 'Main' }).count()))
await page.getByRole('button', { name: 'Plan', exact: true }).first().click()
await page.getByRole('link', { name: 'Money' }).waitFor()

await page.goto(`${base}/?debug&now=${tripNow}#Map`)
await mapReady()
await page.waitForTimeout(1200)
check('opens in Trip mode during the trip', await page.getByRole('button', { name: 'Trip', exact: true }).first().getAttribute('aria-pressed') === 'true')
await page.screenshot({ path: `${out}/map-trip.png` })

const projected = await page.evaluate(() => {
  const m = window.tandemMap
  const box = m.getContainer().getBoundingClientRect()
  const f = m.querySourceFeatures('pins').find((x) => x.properties.active)
  const p = m.project(f.geometry.coordinates)
  return { x: p.x + box.x, y: p.y + box.y, name: f.properties.name, place: f.properties.id }
})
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
