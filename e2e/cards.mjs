// Swiping cards away, the lists, the menu, logging spending and confirmations.
// Run against a throwaway server: PORT=8796 node e2e/cards.mjs
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const doc = async () => (await fetch(`${base}/api/trips/sample`)).json()
const expandAll = async (p) => { const closed = p.locator('[data-row-ids] > button[aria-expanded=false]'); while (await closed.count()) await closed.first().click() }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const fling = async (locator, dx) => {
  await page.waitForTimeout(500) // The sheet is still sliding up until now.
  const box = await locator.boundingBox()
  const y = box.y + 60
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2 + (dx * i) / 8, y)
  await page.mouse.up()
  await page.waitForTimeout(650)
}

await page.goto(`${base}/?now=2027-04-12T00:00:00Z#Map`)
await page.getByRole('button', { name: 'Alex' }).click()
await page.locator('[data-hero]').waitFor()
await page.locator('[data-hero]').click()
const dialog = page.getByRole('dialog')
await dialog.waitFor()
await dialog.getByText('swipe right when done').waitFor()
const first = await dialog.getByRole('article').getAttribute('aria-label')
await fling(dialog.getByRole('article'), 150)
await page.waitForTimeout(500)
let d = await doc()
check('a swipe right finishes the card', d.tabs.Itinerary.find((r) => r.Plan === first)?.Done === 'TRUE', first)
const second = await dialog.getByRole('article').getAttribute('aria-label').catch(() => null)
check('the next card takes its place', second && second !== first, second)
if (second) {
  await dialog.getByRole('button', { name: 'Done. Undo' }).click()
  await page.waitForTimeout(500)
  d = await doc()
  check('undo brings it back', d.tabs.Itinerary.find((r) => r.Plan === first)?.Done !== 'TRUE')
  await fling(dialog.getByRole('article'), 40)
  check('a short drag springs back', (await dialog.getByRole('article').getAttribute('aria-label')) === second)
  await fling(dialog.getByRole('article'), -150)
  d = await doc()
  check('a swipe left moves on without finishing', d.tabs.Itinerary.find((r) => r.Plan === second)?.Done !== 'TRUE')
}
await page.keyboard.press('Escape')
await page.waitForTimeout(350)

await page.goto(`${base}/?now=2027-03-01T00:00:00Z#Bookings`)
await page.getByRole('heading', { name: 'Bookings' }).waitFor()
await expandAll(page)
await page.getByRole('button', { name: /^Like / }).first().click()
// Like writes through sync; poll like the booking tick below.
let liked = false
for (let i = 0; i < 20 && !liked; i++) {
  await page.waitForTimeout(250)
  liked = (await doc()).tabs.Stays.some((r) => r.Votes === 'Alex')
}
check('a like reaches the database', liked)
await page.screenshot({ path: 'local/shots/lists-sample.png' })

await page.getByRole('button', { name: /^Mark booked:/ }).first().click()
const code = page.getByLabel('Confirmation number').first()
await code.fill('TAN123')
await code.blur()
let saved = false
for (let i = 0; i < 20 && !saved; i++) {
  await page.waitForTimeout(250)
  saved = (await doc()).tabs.Bookings.some((r) => r.Confirmation === 'TAN123' && r.Booked === 'TRUE')
}
check('ticking a booking asks for its confirmation', saved, JSON.stringify((await doc()).tabs.Bookings.map((r) => [r.Booked, r.Confirmation])))

// A slip of the finger, or a cancelled booking: it can always go back to not booked, long after the toast.
await page.waitForTimeout(5500)
await page.getByRole('button', { name: 'Undo booking' }).first().click()
let unbooked = false
for (let i = 0; i < 20 && !unbooked; i++) {
  await page.waitForTimeout(250)
  const r = (await doc()).tabs.Bookings.find((x) => x.Confirmation === 'TAN123')
  unbooked = r?.Booked === 'FALSE' && !r['Booked by']
}
check('a booking can be undone after the toast has gone', unbooked)
await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
let rebooked = false
for (let i = 0; i < 20 && !rebooked; i++) {
  await page.waitForTimeout(250)
  rebooked = (await doc()).tabs.Bookings.some((r) => r.Confirmation === 'TAN123' && r.Booked === 'TRUE')
}
check('and that undo can itself be undone', rebooked)

await page.getByRole('link', { name: 'Lists' }).click()
const before = (await doc()).tabs.Checklist.length
await page.getByRole('button', { name: 'Add something' }).click()
const addSheet = page.getByRole('dialog', { name: 'Add' })
check('on Lists, + starts with something to do', (await addSheet.getByRole('radio', { name: 'To do', exact: true }).getAttribute('aria-checked')) === 'true')
await addSheet.getByLabel('Task').fill('Pack hiking boots')
await addSheet.getByRole('button', { name: 'Add', exact: true }).last().click()
await page.waitForTimeout(500)
check('the checklist takes a new item', (await doc()).tabs.Checklist.length === before + 1)

await page.getByRole('button', { name: 'Delete Pack hiking boots' }).click()
await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
await page.waitForTimeout(500)
check('undo brings back a deleted item', await page.getByRole('button', { name: 'Delete Pack hiking boots' }).isVisible())
await page.getByRole('button', { name: 'Delete Pack hiking boots' }).click()
await page.getByRole('button', { name: /^Menu/ }).click()
await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Deleted/ }).click()
await page.getByRole('button', { name: 'Restore' }).click()
await page.waitForTimeout(500)
check('the Deleted list restores it', (await doc()).tabs.Checklist.find((r) => r.Task === 'Pack hiking boots').Deleted === '')

await page.getByRole('button', { name: 'Search', exact: true }).click()
await page.getByLabel('Search this trip').fill('fushimi')
await page.getByRole('button', { name: /Fushimi Inari/ }).first().click()
await page.getByRole('dialog', { name: 'Activity details' }).waitFor()
check('search opens the result', true)
await page.keyboard.press('Escape')
await page.waitForTimeout(350)

// A stay found by a typo lands on its own card, which flashes; a day opens on that day.
await page.keyboard.press('/')
await page.getByLabel('Search this trip').fill('backp inn')
await page.getByRole('button', { name: /Backup Inn/ }).first().click()
await page.locator('[data-row="st-0002"].found').waitFor({ timeout: 3000 })
check('a stay result scrolls to its card', await page.locator('[data-row="st-0002"]').isVisible())
await page.keyboard.press('Control+k')
await page.getByLabel('Search this trip').fill('temples tofu')
await page.keyboard.press('Enter')
await page.waitForTimeout(800)
check('a day result opens that day', page.url().endsWith('#Plan') && await page.getByRole('button', { name: /^Day 2,/ }).getAttribute('aria-current') === 'true')

await page.getByRole('button', { name: 'Add something' }).click()
await page.getByLabel('What', { exact: true }).fill('Sunset walk')
await page.getByRole('dialog', { name: 'Add' }).getByRole('button', { name: 'Add', exact: true }).last().click()
await page.waitForTimeout(600)
check('the add button works from any screen', (await doc()).tabs.Itinerary.some((r) => r.Plan === 'Sunset walk'))

await page.goto(`${base}/?now=2027-03-01T00:00:00Z#Plan`)
await page.getByRole('heading', { name: 'Temples and tofu' }).waitFor().catch(() => {})
const day2 = page.getByRole('region', { name: 'Day 2' })
// Plans with a time run by the clock, so only one without a time has a handle (Parth, 24 Dec 2026).
const rowNames = async () => (await day2.locator('.drag-row .min-w-0 > span:first-child').allTextContents())
const setCells = async (row, cells) => {
  const changes = Object.entries(cells).map(([column, newValue]) => ({ id: crypto.randomUUID(), op: 'set', tab: 'Itinerary', rowId: row.ID, column, newValue, oldValue: row[column] ?? '', at: new Date().toISOString() }))
  await fetch(`${base}/api/trips/sample/changes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who: 'Alex', changes }) })
  await page.reload()
  await day2.locator('.drag-row').first().waitFor()
  await page.waitForTimeout(800)
}
await setCells((await doc()).tabs.Itinerary.find((r) => r.Plan === 'Sunset walk'), { Day: 'Day 2', Date: '2027-04-12' })
const listed = await rowNames()
const top = (await doc()).tabs.Itinerary.filter((r) => listed.includes(r.Plan) && r.Start).sort((a, b) => a.Start.localeCompare(b.Start))[0].Plan
check('a plan with a start time has no handle', !(await day2.getByRole('button', { name: `Move ${top}` }).count()), top)
const handle = day2.getByRole('button', { name: 'Move Sunset walk' })
check('a plan with no start time has one', (await handle.count()) === 1)
await handle.focus()
await page.keyboard.press('ArrowUp')
await page.waitForTimeout(600)
const moved = await rowNames()
check('the handle moves it up the day', moved.indexOf('Sunset walk') === listed.indexOf('Sunset walk') - 1, moved.join(' | '))
await page.screenshot({ path: 'local/shots/dayorder-phone.png' })
await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
await page.waitForTimeout(600)
check('undo puts the order back', (await rowNames()).join() === listed.join())
await handle.focus()
await page.keyboard.press('ArrowUp')
await page.waitForTimeout(600)
const timedNames = async () => { const its = (await doc()).tabs.Itinerary; return (await rowNames()).filter((n) => its.find((r) => r.Plan === n)?.Start) }
const last = (await timedNames()).at(-1)
const lastRow = (await doc()).tabs.Itinerary.find((r) => r.Plan === last)
await setCells(lastRow, { Start: '05:15' })
check('a new start time moves a plan, even on a day that was reordered', (await timedNames())[0] === last, (await rowNames()).join(' | '))
await setCells({ ...lastRow, Start: '05:15' }, { Start: lastRow.Start })

await day2.getByRole('listitem').filter({ hasText: top }).getByRole('button').nth(1).click()
const sheet = page.getByRole('dialog', { name: 'Activity details' })
await sheet.getByRole('button', { name: 'Edit' }).first().click()
await sheet.getByLabel('Paste a Google or Apple Maps link').fill('https://www.google.com/maps/place/Test+Spot/@35,135.7,17z/data=!3d35.0116!4d135.7681')
await sheet.getByLabel('Paste a Google or Apple Maps link').blur()
// Place write and Place ID link both flush async; poll like the booking tick above.
let pinSaved = false
for (let i = 0; i < 20 && !pinSaved; i++) {
  await page.waitForTimeout(250)
  d = await doc()
  const place = d.tabs.Places.find((r) => r.Name === 'Test Spot')
  pinSaved = !!(place && d.tabs.Itinerary.some((r) => r.Plan === top && r['Place ID'] === place.ID))
}
check('a pasted map link becomes a pin', pinSaved)
await page.keyboard.press('Escape')
await page.waitForTimeout(350)

await page.goto(`${base}/?now=2027-03-01T00:00:00Z#Lists/Checks`)
await page.getByRole('heading', { name: 'Plan checks' }).waitFor()
check('checks have a way back', await page.getByRole('link', { name: 'Back to Lists' }).isVisible())

await page.getByRole('button', { name: /^Menu/ }).click()
const menu = page.getByRole('dialog', { name: 'Menu' })
await menu.waitFor()
await menu.getByRole('button', { name: /^Ready for no signal/ }).click()
await menu.getByText('Trip saved on this phone').waitFor()
const mapBox = await menu.getByRole('button', { name: 'Save map' }).boundingBox()
const alertsBox = await menu.getByRole('button', { name: 'Alerts', exact: true }).boundingBox()
check('Ready for no signal has 44 pt buttons', mapBox.height >= 44 && alertsBox.height >= 44)
await menu.getByRole('button', { name: 'Alerts', exact: true }).click()
check('its Alerts button opens Notifications in the same menu', (await menu.getByRole('button', { name: /^Notifications/ }).getAttribute('aria-expanded')) === 'true')
await menu.getByRole('button', { name: /^Ready for no signal/ }).click()
await menu.getByRole('button', { name: 'Save map' }).click()
check('Save map button opens the map', page.url().endsWith('#Map'))
await page.getByRole('button', { name: /^Menu/ }).click()
await menu.waitFor()
await menu.getByRole('button', { name: /^Display/ }).click()
await page.screenshot({ path: 'local/shots/menu-sample.png' })
await Promise.all([page.waitForNavigation(), page.getByRole('radio', { name: 'Dark', exact: true }).click()])
await page.waitForFunction(() => document.documentElement.classList.contains('dark'))
check('dark mode can be chosen by hand', true)
await page.reload()
check('the choice sticks', await page.evaluate(() => document.documentElement.classList.contains('dark')))
await page.evaluate(() => localStorage.removeItem('theme'))

await page.getByRole('link', { name: 'Money' }).click()
await page.getByRole('button', { name: 'Log spending' }).click()
await page.getByLabel('What for').fill('Ramen')
await page.getByLabel('Amount').fill('3000')
await page.getByRole('radiogroup', { name: 'Category' }).getByRole('radio', { name: 'Food' }).click()
check('Log spending opens the shared form, with the right kind chosen', await page.getByRole('radio', { name: 'Spending', checked: true }).isVisible())
await page.getByRole('dialog', { name: 'Add' }).getByRole('button', { name: 'Add', exact: true }).click()
await page.getByRole('region', { name: 'Spending' }).getByText('Ramen').waitFor()
check('spending is logged', true)
check('the split updates', await page.getByRole('region', { name: 'Even up' }).getByText('owes Alex').isVisible())

await page.goto(`${base}/?now=2027-04-12T00:00:00Z#Bookings`)
await page.getByRole('heading', { name: 'Bookings' }).waitFor()
await expandAll(page)
await page.getByRole('button', { name: /^Mark booked:/ }).first().click()
const box = page.getByRole('textbox').first()
const label = await box.getAttribute('aria-label')
await box.fill('ABC123')
await box.press('Enter')
// Sync flush can land after a fixed sleep; poll like the booking tick above.
let confirmSaved = false
for (let i = 0; i < 20 && !confirmSaved; i++) {
  await page.waitForTimeout(250)
  confirmSaved = JSON.stringify((await doc()).tabs).includes('ABC123')
}
check('a confirmation saves', confirmSaved, label)
check('no page errors', !errors.length, errors.join('; '))
await browser.close()
