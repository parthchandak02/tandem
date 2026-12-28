// On the trip: the Plan's map and today's sheet. Days by the date bar or a swipe, Done then a quick
// rating. There are no modes: four tabs, always there.
// Run with: sh scripts/e2e.sh tripmode
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const doc = async () => (await fetch(`${base}/api/trips/sample`)).json()
const row = async (id) => (await doc()).tabs.Itinerary.find((r) => r.ID === id)
const waitRow = async (id, pred) => {
  for (let i = 0; i < 20; i++) {
    const r = await row(id)
    if (pred(r)) return r
    await page.waitForTimeout(200)
  }
  return row(id)
}
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
const cdp = await ctx.newCDPSession(page)
const swipe = async (x1, y1, x2, y2) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] })
  for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 12, y: y1 + ((y2 - y1) * i) / 12 }] }); await page.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(700)
}

await page.goto(`${base}/?now=2027-04-12T00:00:00Z#Map`) // 9 AM in Kyoto on Day 2
await page.getByRole('button', { name: 'Alex' }).click()
const header = page.locator('[data-sheet-header]')
await header.getByText(/^Day 2 · /).waitFor()
check('the map opens on today, with the tab bar there', await page.getByRole('navigation', { name: 'Main' }).isVisible())
check('the sheet leads with now or next and directions', (await header.getByText(/^(Now|Next)/).first().isVisible()) && (await header.getByRole('link', { name: 'Directions' }).isVisible()))
const directions = header.getByRole('link', { name: 'Directions' })
check('online Directions opens the maps app', ((await directions.getAttribute('href')) ?? '').includes('maps.apple.com') && (await directions.getAttribute('target')) === '_blank')

const pickDay = (n) => page.getByRole('button', { name: new RegExp(`^Day ${n}, `) }).first().click()
await pickDay(3)
await page.waitForTimeout(300)
check('the date bar changes the day', await header.getByText(/^Day 3 · /).isVisible())
await pickDay(2)
await page.waitForTimeout(300)
check('and today is one tap back', await header.getByText(/^Day 2 · /).isVisible())
const box = await header.boundingBox()
await swipe(340, box.y + 40, 60, box.y + 46)
check('a sideways swipe changes the day', await header.getByText(/^Day 3 · /).isVisible())
const box3 = await header.boundingBox() // Day 3 has a shorter header, so the sheet sits lower.
await swipe(60, box3.y + 40, 340, box3.y + 46)
check('and swiping back returns', await header.getByText(/^Day 2 · /).isVisible())

// The card opens and closes with a finger, from anywhere on it (Parth, 27 Dec 2026).
const mapBox = async () => page.locator('[data-sheet-header]').evaluate((el) => { const s = el.parentElement; return { top: Math.round(s.getBoundingClientRect().top), y: Math.round(new DOMMatrixReadOnly(getComputedStyle(s).transform).m42) } })
const y = async () => (await mapBox()).y
const finger = async (from, to, steps = 12, wait = 16) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: from }] })
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: from + ((to - from) * i) / steps }] }); await page.waitForTimeout(wait) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(600)
}
const body = page.locator('[data-sheet-body]')
const closed = await y()
let top = (await mapBox()).top
await finger(top + 50, top + 30, 6, 60)
check('a small slow drag settles back where it was', (await y()) === closed, `${closed} to ${await y()}`)
await finger(top + 50, top - 40, 4)
const half = await y()
check('a short flick up opens it a step', half < closed && half > 0, `${closed} to ${half}`)
top = (await mapBox()).top
await finger(top + 300, top + 200, 4)
check('a flick up on the list opens it fully', (await y()) === 0, String(await y()))
await finger(700, 500)
const scrolled = await body.evaluate((el) => el.scrollTop)
check('fully open, the list scrolls', scrolled > 50 && (await y()) === 0, `${scrolled}`)
await finger(400, 460)
check('and a drag down scrolls it back before closing anything', (await y()) === 0 && (await body.evaluate((el) => el.scrollTop)) < scrolled)
await body.evaluate((el) => { el.scrollTop = 0 })
await finger(420, 520, 4)
check('at the top of the list, a flick down closes it a step', (await y()) === half, String(await y()))
top = (await mapBox()).top
await finger(top + 60, 780, 8)
check('and a long pull puts the map back', (await y()) === closed, String(await y()))
await page.getByRole('button', { name: 'Show the whole day' }).click()
await page.waitForTimeout(600)
check('a tap on the handle opens it too', (await y()) === 0)
await page.getByRole('button', { name: 'Show the map' }).click()
await page.waitForTimeout(600)
check('and closes it', (await y()) === closed)
await pickDay(3)
await page.waitForTimeout(400)
check('another day is just its name over the map', !(await header.getByRole('link', { name: 'Directions' }).count()) && !(await header.getByText('First up').count()))
await pickDay(2)
await page.waitForTimeout(400)

// Tonight shows the stay's booking state, a Book button while unbooked, and its confirmation file.
const tonight = page.getByRole('region', { name: 'Tonight' })
await tonight.scrollIntoViewIfNeeded()
check('Tonight says the stay is not booked yet', await tonight.getByText('Not booked yet').isVisible())
await tonight.getByRole('button', { name: 'Book', exact: true }).click()
check('and Book opens Book next', await page.getByRole('dialog', { name: 'Book next' }).isVisible())
await page.getByRole('dialog', { name: 'Book next' }).getByRole('button', { name: 'Close' }).first().click()
check('a link-only confirmation says it needs signal', await tonight.getByRole('button', { name: /Hotel Kyoto confirmation.*Needs signal/ }).isVisible())
await tonight.getByRole('button', { name: 'Hotel Kyoto confirmation' }).click()
check('the stay confirmation opens from Tonight', await page.getByRole('dialog', { name: 'Hotel Kyoto confirmation' }).isVisible())
await page.getByRole('dialog', { name: 'Hotel Kyoto confirmation' }).getByRole('button', { name: 'Close' }).first().click()
await page.waitForTimeout(400)

const hero = (await header.locator('[data-hero]').textContent()) ?? ''
const heroId = (await doc()).tabs.Itinerary.find((r) => hero.includes(r.Plan))?.ID
await header.getByRole('button', { name: /^Done: / }).click()
check('Done marks it done', (await waitRow(heroId, (r) => r?.Done === 'TRUE'))?.Done === 'TRUE', heroId)
const rate = header.getByText(/^How was /)
check('then asks how it was', await rate.isVisible())
await header.getByRole('button', { name: /^4 stars for / }).click()
check('one tap saves the stars', (await waitRow(heroId, (r) => r?.Rating === '4'))?.Rating === '4')
check('and the question goes away', !(await rate.isVisible()))

// The details of a done plan let you change the stars and add a line.
await page.evaluate(() => { location.hash = 'Plan' })
await page.getByRole('region', { name: 'Day 2' }).getByRole('button', { name: /done ·/ }).click()
await page.getByRole('region', { name: 'Day 2' }).getByRole('button', { name: /Fushimi Inari/ }).last().click()
const sheet = page.getByRole('dialog').filter({ has: page.getByRole('region', { name: 'How was it?' }) })
await sheet.waitFor()
await sheet.getByRole('button', { name: 'Add a note' }).click()
await sheet.getByLabel('Review').fill('Worth the climb')
await sheet.getByLabel('Review').blur()
check('a note saves as the review', (await waitRow(heroId, (r) => r?.Review === 'Worth the climb'))?.Review === 'Worth the climb')
await page.keyboard.press('Escape'); await page.waitForTimeout(400)
await pickDay(3)
await page.waitForTimeout(700)
await page.getByRole('link', { name: 'Map', exact: true }).click()
await header.getByText(/^Day 3 · /).waitFor()
check('the map opens on the day the list was on', true)
await pickDay(2)
const tabs = await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents()
check('four tabs, no more', tabs.map((t) => t.replace(/\d+/g, '')).join(',') === 'Plan,Bookings,Lists,Money', tabs.join(','))

await ctx.setOffline(true)
await page.evaluate(() => window.dispatchEvent(new Event('offline')))
const popup = page.waitForEvent('popup', { timeout: 1500 }).then(() => true).catch(() => false)
await header.getByRole('link', { name: 'Directions' }).click()
check('offline Directions stays in Tandem', !(await popup) && page.url().startsWith(base))
await page.locator('.maplibregl-marker').waitFor({ timeout: 8000 })
check('offline Directions focuses the place on the map', (await page.locator('.maplibregl-marker').count()) > 0)
await tonight.scrollIntoViewIfNeeded()
const nightPopup = page.waitForEvent('popup', { timeout: 1500 }).then(() => true).catch(() => false)
await tonight.getByRole('link', { name: 'Directions' }).click()
check('offline Tonight Directions stays on the day map', !(await nightPopup) && page.url().startsWith(base) && (await header.getByText(/^Day 2 · /).isVisible()))
check('no page errors', !errors.length, errors.join(' | '))
await browser.close()
