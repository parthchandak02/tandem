// Map extras: drive times on the route, the style switch, Next stop on the trip, reopening where
// you left off, the quieter pin card and adding a place found by search.
// Run against a throwaway server: PORT=8796 node e2e/maps.mjs
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const doc = async () => (await fetch(`${base}/api/trips/sample`)).json()
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const ready = () => page.waitForFunction(() => window.tandemMap?.getSource('pins') && window.tandemMap.areTilesLoaded(), null, { timeout: 30000 })

await page.goto(`${base}/?debug&now=2027-03-01T00:00:00Z#Map`)
await page.getByRole('button', { name: 'Alex' }).click()
await ready()
await page.getByRole('button', { name: /^Day 2,/ }).first().click()
await page.waitForTimeout(2000)
const times = await page.evaluate(() => window.tandemMap.queryRenderedFeatures({ layers: ['route-times'] }).map((f) => f.properties.time))
// A fresh test server may not have fetched any road shapes yet, and without them there are no times.
const roads = Object.keys(await (await fetch(`${base}/api/trips/sample/lines`)).json()).length
if (roads) check('the day shows drive times on its route', times.length > 0, times.join(', '))
else console.log('SKIP  drive times: no road shapes fetched on this test server yet')

await page.getByRole('button', { name: 'Map style' }).click()
check('the key sits with the map styles', await page.getByLabel('Map key').isVisible())
await page.getByRole('menuitemradio', { name: /Topo/ }).click()
await page.waitForFunction(() => window.tandemMap.getLayer('hillshade') && window.tandemMap.getLayer('contour-lines'), null, { timeout: 20000 }).then(() => check('Topo adds hill shading and contours', true)).catch(() => check('Topo adds hill shading and contours', false))
await page.waitForTimeout(2500)
await page.screenshot({ path: 'local/shots/topo.png' })
const hasKey = !!(await (await fetch(`${base}/api/map-config`)).json()).linzKey
await page.getByRole('button', { name: 'Map style' }).click()
if (hasKey) {
  await page.getByRole('menuitemradio', { name: /Aerial/ }).click()
  check('Aerial adds the photo layer', await page.waitForFunction(() => window.tandemMap.getLayer('aerial'), null, { timeout: 10000 }).then(() => true).catch(() => false))
  await page.getByRole('button', { name: 'Map style' }).click()
} else check('Aerial waits for a LINZ key', await page.getByRole('menuitemradio', { name: /Aerial/ }).isDisabled())
await page.getByRole('menuitemradio', { name: /^Map/ }).click().catch(() => {})

const before = await page.evaluate(() => ({ z: window.tandemMap.getZoom(), c: window.tandemMap.getCenter() }))
await page.reload()
await ready()
await page.waitForTimeout(800)
const after = await page.evaluate(() => ({ z: window.tandemMap.getZoom(), c: window.tandemMap.getCenter() }))
check('the map reopens where it was left', Math.abs(after.z - before.z) < 0.3 && Math.abs(after.c.lng - before.c.lng) < 0.05, `${before.z.toFixed(2)} then ${after.z.toFixed(2)}`)

const pin = await page.evaluate(() => { const f = window.tandemMap.queryRenderedFeatures({ layers: ['stays'] })[0]; if (!f) return null; const q = window.tandemMap.project(f.geometry.coordinates); return { x: q.x, y: q.y } })
if (pin) {
  await page.mouse.click(pin.x, pin.y)
  await page.waitForTimeout(500)
  check('the pin card has no question box', !(await page.getByText('Is it in the right spot?').isVisible()))
  await page.screenshot({ path: 'local/shots/pincard.png' })
  await page.mouse.click(5, 120)
}

await page.getByRole('button', { name: 'Search', exact: true }).click()
await page.getByLabel('Search this trip').fill('Kinkaku-ji')
const spot = page.getByRole('region', { name: 'Add a new place' }).getByRole('button').first()
await spot.waitFor({ timeout: 15000 }).catch(() => {})
if (await spot.isVisible()) {
  const name = (await spot.innerText()).split('\n')[0]
  await spot.click()
  await page.getByRole('button', { name: 'Add to the plan' }).click({ timeout: 10000 })
  await page.waitForTimeout(800)
  const d = await doc()
  const place = d.tabs.Places.find((r) => r.Name === name)
  check('a searched place goes into the plan with its pin', !!place && d.tabs.Itinerary.some((r) => r.Plan === name && r['Place ID'] === place.ID), name)
} else check('search finds a new place', false, 'no results from Photon')

await page.goto(`${base}/?debug&now=2027-04-12T00:00:00Z#Map`)
await ready()
await page.waitForTimeout(800)
check('Trip mode leads with the next stop and its directions', await page.locator('[data-sheet-header]').getByRole('link', { name: 'Directions' }).first().isVisible())
await page.screenshot({ path: 'local/shots/nextstop.png' })

await page.getByRole('button', { name: /^Menu/ }).click()
await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Display/ }).click()
await page.getByRole('checkbox', { name: 'Open the map where I left it' }).uncheck()
check('remembering can be turned off', await page.evaluate(() => localStorage.getItem('rememberMap') === 'false' && !localStorage.getItem('mapView')))
check('no page errors', !errors.length, errors.join('; '))
await browser.close()
