// The three day cards (Parth, 24 Dec 2026): the drawing, a photo that opens two or three photos of
// every place that day, and plain words. Also that nothing on a card changes size or shifts as the
// day changes, which used to show as a flicker.
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const browser = await chromium.launch()
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed++ }

// Stand-in pictures: plain hills in a different colour each, so no real photo ships with the repo.
const hills = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><rect width="960" height="540" fill="hsl(${n * 67} 45% 72%)"/><path d="M0 400 260 160 480 380 700 120 960 390V540H0Z" fill="hsl(${n * 67} 35% 38%)"/></svg>`
const set = (id, n) => ({
  Photo: `/photos/test/${id}-0.jpg`, 'Photo credit': 'Test hills, CC0',
  Photos: Array.from({ length: n - 1 }, (_, i) => `/photos/test/${id}-${i + 1}.jpg | Test hills ${i + 2}, CC0`).join('\n'),
})
const PHOTOS = { 'pl-fushimi': set('fushimi', 3), 'pl-gion': set('gion', 2) }

const open = async (width, height, scheme, card, reducedMotion = 'no-preference') => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' })
  await ctx.addInitScript((c) => { localStorage.setItem('seenIntro', 'true'); if (c && !localStorage.getItem('dayCard')) localStorage.setItem('dayCard', JSON.stringify(c)) }, card)
  // Gives two places photos on the way to the phone; the trip on the server is left alone.
  await ctx.route(/\/api\/trips\/sample(\?|$)/, async (route) => {
    const res = await route.fetch()
    if (!res.ok() || route.request().method() !== 'GET') return route.fulfill({ response: res })
    const body = await res.json()
    const doc = body.tabs ? body : body.doc
    for (const row of doc?.tabs?.Places ?? []) Object.assign(row, PHOTOS[row.ID] ?? {})
    await route.fulfill({ response: res, json: body })
  })
  await ctx.route(/\/photos\/test\//, (route) => route.fulfill({ contentType: 'image/svg+xml', body: hills([...route.request().url()].reduce((n, c) => n + c.charCodeAt(0), 0) % 7) }))
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.evaluate(() => { location.hash = 'Plan' })
  await page.locator('[data-day-card]').first().waitFor()
  await page.waitForTimeout(800)
  return { ctx, page }
}
const card = (page, day) => page.locator(`section[aria-label="Day ${day}"] [data-day-card]`)
const goTo = async (page, day) => { await page.getByRole('button', { name: new RegExp(`^Day ${day}, `) }).first().click(); await page.waitForTimeout(1200) }

const flicker = async () => {
  const { ctx, page } = await open(390, 844, 'dark')
  await page.getByRole('button', { name: /^Day 2, / }).first().click()
  const seen = await page.evaluate(async () => {
    const card = document.querySelector('section[aria-label="Day 2"] [data-day-card]')
    const sizes = new Set()
    const end = performance.now() + 1500
    while (performance.now() < end) {
      for (const el of [card, card.querySelector('h1'), card.querySelector('img')]) { const r = el.getBoundingClientRect(); sizes.add(`${el.tagName} ${r.width.toFixed(1)}x${r.height.toFixed(1)} ${(r.top - card.getBoundingClientRect().top).toFixed(1)}`) }
      await new Promise(requestAnimationFrame)
    }
    return [...sizes]
  })
  check(seen.length === 3, `the card, its words and its picture keep one size while the day changes (${seen.join(', ')})`)
  check(await card(page, 3).evaluate((el) => el.closest('section').checkVisibility({ contentVisibilityAuto: true }) && getComputedStyle(el.closest('section')).contentVisibility === 'visible'), 'the next day is drawn before you swipe to it')
  check(await card(page, 0).evaluate((el) => getComputedStyle(el.closest('section')).contentVisibility === 'auto'), 'days further away are still skipped')
  await ctx.close()
}

const cards = async (width, height, scheme) => {
  const { ctx, page } = await open(width, height, scheme)
  const at = `${width}px ${scheme}`
  await goTo(page, 2)
  check(await card(page, 2).locator('img.drawing').count() > 0, `${at}: a day opens with its drawing until you choose otherwise`)

  // Choosing in the menu changes the days straight away.
  await page.getByRole('button', { name: /^Menu/ }).first().click()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await menu.getByRole('button', { name: /^Display/ }).click()
  await menu.getByRole('radio', { name: 'Photos', exact: true }).click()
  await menu.getByRole('radio', { name: 'Photos', exact: true }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: `local/shots/daycard-setting-${width}-${scheme}.png` })
  await menu.getByRole('button', { name: 'Close' }).click()
  await page.waitForTimeout(500)
  check(await card(page, 2).locator('img[src^="/photos/"]').count() === 1 && await card(page, 2).locator('img.drawing').count() === 0, `${at}: Photos shows the main place's photo`)
  check(await card(page, 4).locator('img.drawing').count() > 0, `${at}: a day with no photo keeps its drawing`)
  check(await card(page, 4).getByRole('button').count() === 0, `${at}: and has nothing to tap`)
  await page.screenshot({ path: `local/shots/daycard-photos-${width}-${scheme}.png` })

  await card(page, 2).getByRole('button', { name: /^Photos of Day 2/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Temples and tofu' })
  await sheet.waitFor()
  await page.waitForTimeout(600)
  const places = await sheet.locator('[data-place-photos]').evaluateAll((els) => els.map((el) => [el.querySelector('h3').textContent, el.querySelectorAll('img').length]))
  check(JSON.stringify(places) === JSON.stringify([['Fushimi Inari', 3], ['Gion', 2]]), `${at}: tapping shows every place with its photos (${JSON.stringify(places)})`)
  await page.screenshot({ path: `local/shots/daycard-places-${width}-${scheme}.png` })
  const strip = sheet.locator('[data-strip]').first()
  await strip.evaluate((el) => el.scrollTo({ left: el.clientWidth }))
  await page.waitForTimeout(400)
  check(await sheet.getByText('Test hills 2, CC0').first().isVisible(), `${at}: swiping turns to the next photo and its own credit`)
  if (width >= 768) {
    await sheet.getByRole('button', { name: 'Next photo' }).first().click()
    await page.waitForTimeout(600)
    check(await strip.evaluate((el) => Math.round(el.scrollLeft / el.clientWidth)) === 2, `${at}: arrows turn photos on a wide screen`)
  }
  await page.keyboard.press('Escape')

  await page.evaluate(() => localStorage.setItem('dayCard', '"text"'))
  await page.reload()
  await page.locator('[data-day-card]').first().waitFor()
  await page.waitForTimeout(800)
  await goTo(page, 2)
  check(await page.locator('[data-day-card] img').count() === 0, `${at}: Text shows no pictures, and the choice is kept`)
  check(/Kyoto/.test(await card(page, 2).textContent()) && /Temples and tofu/.test(await card(page, 2).textContent()), `${at}: Text still says when, where and what`)
  const heights = await card(page, 2).evaluate((el) => el.offsetHeight)
  check(heights < 90, `${at}: Text takes about half the room (${heights}px)`)
  await page.screenshot({ path: `local/shots/daycard-text-${width}-${scheme}.png` })
  await ctx.close()
}

const guest = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(() => localStorage.setItem('dayCard', '"text"'))
  const p = await ctx.newPage()
  await p.goto(`http://127.0.0.1:${process.env.VIEW_PORT}/view#Plan`)
  await p.locator('[data-day-card]').first().waitFor()
  check(await p.locator('[data-day-card] img.drawing').count() > 0, 'signed out, days always show their drawings')
  await ctx.close()
}

await Promise.all([flicker(), cards(390, 844, 'light'), cards(390, 844, 'dark'), cards(1280, 860, 'light'), cards(1280, 860, 'dark'), guest()])
await browser.close()
if (failed) { console.log(`${failed} failed`); process.exit(1) }
