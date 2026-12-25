// The Trip tab: the map and one day sheet. Days by swipe or arrows, Wallet and spending one tap away,
// Done then a quick rating. Since 25 Nov 2026 there are no modes: one tab bar, always there.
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
check('the Trip tab opens on today, with the tab bar there', await page.getByRole('navigation', { name: 'Main' }).isVisible())
check('the sheet leads with now or next and directions', (await header.getByText(/^(Now|Next)/).first().isVisible()) && (await header.getByRole('link', { name: 'Directions' }).isVisible()))
const directions = header.getByRole('link', { name: 'Directions' })
check('online Directions opens the maps app', ((await directions.getAttribute('href')) ?? '').includes('maps.apple.com') && (await directions.getAttribute('target')) === '_blank')

await header.getByRole('button', { name: 'Next day' }).click()
check('the arrow moves to the next day', await header.getByText(/^Day 3 · /).isVisible())
await header.getByRole('button', { name: 'Back to today' }).click()
check('Back to today returns', await header.getByText(/^Day 2 · /).isVisible())
const box = await header.boundingBox()
await swipe(340, box.y + 40, 60, box.y + 46)
check('a sideways swipe changes the day', await header.getByText(/^Day 3 · /).isVisible())
await swipe(60, box.y + 40, 340, box.y + 46)
check('and swiping back returns', await header.getByText(/^Day 2 · /).isVisible())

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

await header.getByRole('button', { name: 'Wallet' }).click()
await page.getByRole('dialog', { name: 'Wallet' }).waitFor()
check('Wallet opens over the map', await page.getByRole('heading', { name: 'Wallet' }).isVisible())
await page.getByRole('button', { name: 'Back to trip' }).click()
check('and closes back to it', !(await page.getByRole('dialog', { name: 'Wallet' }).count()))

await header.getByRole('button', { name: 'Log spending' }).click()
const add = page.getByRole('dialog', { name: 'Add' })
await add.waitFor()
check('Spend opens the spending form', (await add.getByRole('button', { name: 'Spending' }).getAttribute('aria-pressed')) === 'true')
await add.getByRole('button', { name: 'Close' }).click()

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
await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Trip' }).click()
await header.getByText(/^Day 2 · /).waitFor()
check('the Trip tab takes you back to today', true)
const tabs = await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents()
check('one tab bar has every screen', ['Trip', 'Plan', 'To do', 'Wallet', 'Money'].every((t) => tabs.includes(t)), tabs.join(','))
check('there is no Plan or Trip switch any more', !(await page.getByRole('group', { name: 'Mode' }).count()))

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
