// The wide-screen layout: a full map with a docked panel, a side rail and day columns.
// Run: PORT=8793 WHO=Parth NOW=2027-01-31T05:00:00Z PLAN_NOW=2026-11-02T00:00:00Z node e2e/wide.mjs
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
for (const [w, h] of [[1440, 900], [820, 1100]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}/?debug&now=${planNow}#Map`)
  await page.getByRole('button', { name: who }).click()
  await page.waitForFunction(() => window.tandemMap?.getSource('pins') && window.tandemMap.areTilesLoaded(), null, { timeout: 30000 })
  await page.waitForTimeout(1200)
  const canvas = await page.locator('canvas.maplibregl-canvas').boundingBox()
  const panel = await page.locator('[data-sheet-header]').boundingBox()
  const rail = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
  check(`${w}: map fills everything right of the rail`, Math.abs(canvas.x + canvas.width - w) < 2 && Math.abs(canvas.x - rail.width) < 2, `${canvas.width} wide`)
  check(`${w}: the nav is a rail`, rail.height === h && rail.width < 100)
  check(`${w}: the panel docks left, under the date bar`, panel.width >= 370 && panel.x < rail.width + 24 && Math.abs(panel.y - canvas.y) < 30)
  await page.screenshot({ path: `${out}/wide-${w}-map.png` })
  const inView = await page.evaluate(() => { return window.tandemMap.queryRenderedFeatures({ layers: ['stays'] }).length })
  check(`${w}: stays are visible beside the panel`, inView >= 8, `${inView}`)
  await page.getByRole('link', { name: 'List', exact: true }).click()
  await page.waitForTimeout(700)
  const columns = await page.locator('[data-day-pager] > section').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.width > 0 }).length)
  check(`${w}: Plan shows days side by side`, columns >= 2, `${columns} columns`)
  await page.screenshot({ path: `${out}/wide-${w}-plan.png` })
  check(`${w}: nothing scrolls the page sideways`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  check(`${w}: no page errors`, !errors.length, errors.join('; '))
  await ctx.close()
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
await page.goto(`${base}/?debug&now=${tripNow}#Map`)
await page.getByRole('button', { name: who }).click()
await page.waitForTimeout(1500)
await page.waitForTimeout(700)
await page.screenshot({ path: `${out}/wide-1440-trip.png` })
await browser.close()
