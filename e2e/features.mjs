// Book next, documents, alerts, weather, Today and Tomorrow, and the welcome. Run with
// sh scripts/e2e.sh features, which sets PORT and TANDEM_DATA_DIR for a throwaway server.
import '../server/sqliteWarning.mjs'
import { chromium } from 'playwright'
// To book rows are slim until opened (26 Nov 2026); tests open them all, as a person would.
const expandAll = async (p) => { const b = p.getByRole('button', { name: 'Expand all' }); if (await b.count()) await b.first().click() }
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

const base = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const out = 'local/shots/features'
fs.mkdirSync(out, { recursive: true })
const row = async (tab, id) => (await (await fetch(`${base}/api/trips/sample`)).json()).tabs[tab].find((r) => r.ID === id)

// Weather as the Mac mini would have saved it: a rough forecast for Day 2, typical for the rest.
const reading = (date, kind, extra = {}) => ({ date, name: 'Kyoto', kind, code: kind === 'forecast' ? 1 : null, high: 20, low: 11, rainChance: 10, rainMm: 0, wind: 10, gusts: 20, sunrise: '05:31', sunset: '18:20', uv: 5, ...extra })
const weather = {
  tripId: 'sample', fetchedAt: '2027-04-11T20:00:00.000Z', typicalYears: '2016 to 2025',
  days: {
    '2027-04-11': [reading('2027-04-11', 'forecast')],
    '2027-04-12': [reading('2027-04-12', 'forecast', { code: 63, rainChance: 90, rainMm: 20 })],
    '2027-04-13': [reading('2027-04-13', 'typical', { rainChance: 30 })],
    '2027-04-14': [reading('2027-04-14', 'typical')],
  },
}
const db = new DatabaseSync(path.join(process.env.TANDEM_DATA_DIR, 'tandem.sqlite'))
db.prepare('INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES (?, ?, ?)').run('weather:sample', JSON.stringify(weather), new Date().toISOString())
db.close()

const browser = await chromium.launch()
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: 'America/Los_Angeles' }

// The welcome shows once, then never again.
{
  const ctx = await browser.newContext(phone)
  const page = await ctx.newPage()
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.getByRole('button', { name: 'Alex' }).click()
  const welcome = page.getByRole('dialog', { name: 'Welcome, Alex' })
  await welcome.waitFor()
  check('a first visit gets a welcome', true)
  await page.screenshot({ path: `${out}/welcome.png` })
  await welcome.getByRole('button', { name: 'Got it' }).click()
  await page.reload()
  await page.waitForTimeout(800)
  check('the welcome shows only once', !(await welcome.isVisible()))
  await ctx.close()
}

const ctx = await browser.newContext(phone)
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

// 10 AM in California on 1 Mar 2027: two bookings are due today.
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Bookings`)
await page.getByRole('button', { name: 'Alex' }).click()
await page.waitForTimeout(600)
await expandAll(page)

// What needs you, in the menu behind your initial
const initial = page.getByRole('button', { name: /^Menu/ })
check('your initial shows what needs you', /need you/.test(await initial.getAttribute('aria-label')), await initial.getAttribute('aria-label'))
await initial.click()
const menu = page.getByRole('dialog', { name: 'Menu' })
check('the menu lists today\'s bookings', await menu.getByText('2 bookings due today').isVisible())
await menu.getByRole('button', { name: /^Notifications/ }).click()
const note = menu.getByText(/notifications|Home Screen/i).nth(1)
await note.waitFor({ timeout: 5000 }).catch(() => {})
check('it explains notifications for this browser', await note.isVisible())
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/alerts.png` })
await menu.getByRole('checkbox', { name: 'Free cancellation ending' }).uncheck()
await page.waitForTimeout(600)
const people = await (await fetch(`${base}/api/people`)).json()
check('turning a kind off saves for that person', people.find((p) => p.name === 'Alex').alerts.cancel === false)
await menu.getByRole('button', { name: 'Close' }).click()

// Book next (on Bookings)
await page.evaluate(() => { location.hash = 'Bookings' })
await page.getByRole('button', { name: /Book next, one at a time/ }).first().click()
const flow = page.getByRole('dialog', { name: 'Book next' })
const first = await flow.locator('article h3').textContent()
// Return flights were due 1 Feb and still aren't booked, so they lead.
check('Book next starts with the most pressing', first === 'Return flights', first)
check('flights get price comparisons', await flow.getByRole('link', { name: 'Kayak' }).isVisible())
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/book-next.png` })
// The due line sets, clears and changes the book-by date, and the card stays put while the queue re-sorts.
await flow.getByRole('button', { name: /Book by .* ago/ }).click()
await flow.getByRole('button', { name: 'Clear' }).click()
await page.waitForTimeout(1500)
check('clearing the book-by date saves an empty cell', (await row('Bookings', 'bk-0001'))['Book by'] === '')
check('it then says No deadline on the same card', (await flow.locator('article h3').textContent()) === 'Return flights' && (await flow.getByText('No deadline').isVisible()))
await flow.getByRole('button', { name: /Set date/ }).click()
await flow.getByLabel('Book by').fill('2027-02-01')
await flow.getByRole('button', { name: 'Save' }).click()
await page.waitForTimeout(1500)
check('setting a book-by date saves it for both phones', (await row('Bookings', 'bk-0001'))['Book by'] === '2027-02-01')
await flow.getByRole('button', { name: "I'm booking this" }).click()
await page.waitForTimeout(1500)
check('saying "I\'m booking this" reaches the other phone', (await row('Bookings', 'bk-0001'))['Started by'] === 'Alex')
check('it shows you are on it', await flow.getByText(/You're booking this/).isVisible())
await flow.getByRole('button', { name: 'Book with Claude' }).click()
await flow.getByRole('button', { name: /Copy the message for Claude/ }).click()
const prompt = await page.evaluate(() => navigator.clipboard.readText())
check('the Claude message names the trip and booking', prompt.includes('trip sample, booking bk-0001'), prompt.slice(0, 80))
check('the booked form waits behind one tap', !(await flow.getByRole('textbox', { name: 'Confirmation number' }).isVisible()))
await flow.getByRole('button', { name: 'I booked it' }).click()
await flow.getByRole('textbox', { name: 'Confirmation number' }).fill('RYO-77')
await flow.getByRole('spinbutton', { name: 'Total paid' }).fill('58000')
await flow.getByLabel('Free to cancel until').fill('2027-04-01')
await flow.getByRole('button', { name: 'Mark booked' }).click()
await page.waitForTimeout(1500)
const b4 = await row('Bookings', 'bk-0001')
check('marking booked saves who, the code, the price and the cancel date', b4.Booked === 'TRUE' && b4['Booked by'] === 'Alex' && b4.Confirmation === 'RYO-77' && b4['Cost total'] === '58000' && b4['Cancel by'] === '2027-04-01' && b4['Started by'] === '', JSON.stringify(b4).slice(0, 160))
const addShortcut = flow.getByRole('button', { name: 'Add confirmation document' })
check('without an offline file, it offers an Add confirmation document shortcut first', await addShortcut.isVisible())
await addShortcut.click()
const addDialog = page.getByRole('dialog', { name: 'Add a document' })
check('the shortcut opens Add a document linked to that booking', await addDialog.isVisible() && await addDialog.getByRole('button', { name: /Belongs to: Return flights/ }).isVisible())
await addDialog.getByRole('button', { name: 'Close' }).click()
await flow.getByRole('button', { name: 'Not now' }).click()
check('it moves on to the next one', (await flow.locator('article h3').textContent()) === 'Hakone Ryokan Sample')
check('and says it was booked', await flow.getByText(/Booked Return flights/).isVisible())
await flow.getByRole('button', { name: 'Close' }).click()

// Removing an unneeded booking closes the sheet, offers Undo, drops it from Book next, and Restore brings it back.
const railCard = page.getByRole('article', { name: 'Rail passes' })
await railCard.getByRole('button', { name: 'Book', exact: true }).click()
await flow.waitFor()
await flow.getByRole('button', { name: 'Not needed, remove' }).click()
await flow.waitFor({ state: 'hidden' })
const toast = page.getByRole('status').filter({ hasText: 'Deleted Rail passes' })
check('removing a booking closes the sheet and shows the Undo toast', !(await flow.isVisible()) && await toast.isVisible())
await toast.getByRole('button', { name: 'Undo' }).click()
await page.waitForTimeout(800)
check('tapping Undo brings the booking back', await railCard.isVisible())
await railCard.getByRole('button', { name: 'Book', exact: true }).click()
await flow.waitFor()
await flow.getByRole('button', { name: 'Not needed, remove' }).click()
await flow.waitFor({ state: 'hidden' })
let removedRow = await row('Bookings', 'bk-0005')
for (let i = 0; i < 20 && removedRow.Deleted !== 'TRUE'; i++) {
  await page.waitForTimeout(200)
  removedRow = await row('Bookings', 'bk-0005')
}
check('removing saves Deleted=TRUE and drops the booking from the list and left-to-book count', removedRow.Deleted === 'TRUE' && !(await railCard.isVisible()) && await page.getByRole('group', { name: '1 of 4 booked' }).isVisible() && await page.getByRole('link', { name: 'To book 3' }).isVisible())
await page.getByRole('button', { name: /Book next, one at a time/ }).click()
await flow.waitFor()
check('removed booking is gone from Book next and its count', await flow.getByText('1 of 4 booked, 3 to go').isVisible())
await flow.getByRole('button', { name: 'Close' }).click()
await initial.click()
await menu.getByRole('button', { name: /^Deleted/ }).click()
const deletedRow = page.locator('[data-row="bk-0005"]')
// The list changes on the hash change, a moment after the tap.
await deletedRow.waitFor({ timeout: 3000 }).catch(() => {})
check('removed booking appears under Deleted', await deletedRow.isVisible())
await deletedRow.getByRole('button', { name: 'Restore' }).click()
let restoredRow = await row('Bookings', 'bk-0005')
for (let i = 0; i < 20 && restoredRow.Deleted === 'TRUE'; i++) {
  await page.waitForTimeout(200)
  restoredRow = await row('Bookings', 'bk-0005')
}
await page.getByRole('link', { name: 'Bookings' }).click()
await page.locator('[data-row-ids~="bk-0005"]').waitFor({ timeout: 3000 }).catch(() => {})
check('Restore brings the booking back to To book', restoredRow.Deleted !== 'TRUE' && await page.locator('[data-row-ids~="bk-0005"]').isVisible() && await page.getByRole('group', { name: '1 of 5 booked' }).isVisible() && await page.getByRole('link', { name: 'To book 4' }).isVisible())

// Stays say whether they're booked, and book from right there.
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Lists/Stays`)
await page.waitForTimeout(600)
await expandAll(page)
const kyoto = page.getByRole('article', { name: 'Hotel Kyoto Sample' })
check('a stay left to book sits under To book', await kyoto.isVisible() && await page.getByRole('link', { name: /^To book/ }).getAttribute('aria-current') === 'page')
check('a stay shows its booking\'s files', await kyoto.getByRole('button', { name: /Hotel Kyoto confirmation/ }).isVisible())
await kyoto.getByRole('button', { name: 'Book', exact: true }).click()
const stayFlow = page.getByRole('dialog', { name: 'Book next' })
check('Book this stay opens Book next on that stay', (await stayFlow.locator('article h3').textContent()) === 'Hotel Kyoto Sample')
await page.screenshot({ path: `${out}/stay-book.png` })
await stayFlow.getByRole('button', { name: 'Close' }).click()
await page.screenshot({ path: `${out}/stays.png` })

// Documents
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Lists/Docs`)
check('the sample document is listed', await page.getByRole('button', { name: /Hotel Kyoto confirmation/ }).isVisible())
await page.getByRole('button', { name: 'Add a document' }).first().click()
const add = page.getByRole('dialog', { name: 'Add a document' })
await add.getByLabel('Google Drive or other link').fill('https://drive.google.com/file/d/1abcDEF/view?usp=sharing')
await add.getByLabel('Title').fill('Travel insurance')
await add.getByRole('radiogroup', { name: 'Kind' }).getByRole('radio', { name: 'Insurance' }).click()
await add.getByRole('button', { name: 'Save document' }).click()
await page.waitForTimeout(1200)
check('a Drive link becomes a document', await page.getByRole('button', { name: /Travel insurance/ }).isVisible())
await page.getByRole('button', { name: /Travel insurance/ }).click()
const viewer = page.getByRole('dialog', { name: 'Travel insurance' })
check('a Drive file shows inside the app', (await viewer.locator('iframe').getAttribute('src')) === 'https://drive.google.com/file/d/1abcDEF/preview')
await viewer.getByRole('button', { name: 'Close' }).click()
await page.getByRole('button', { name: 'Add a document' }).first().click()
await add.locator('input[type=file]').setInputFiles({ name: 'Tea ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') })
await add.getByText('Tea ticket.pdf').waitFor()
check('an upload fills in the title', (await add.getByLabel('Title').inputValue()) === 'Tea ticket')
await add.getByRole('button', { name: /^Belongs to/ }).click()
await page.getByRole('listbox', { name: 'Belongs to' }).getByRole('option', { name: /Tea ceremony/ }).click()
check('a long list opens as a Tandem panel, not a browser menu', await add.getByRole('button', { name: /Belongs to: Tea ceremony/ }).isVisible())
await add.getByRole('button', { name: 'Save document' }).click()
await page.waitForTimeout(1500)
const docs = (await (await fetch(`${base}/api/trips/sample`)).json()).tabs.Documents
const tea = docs.find((d) => d.Title === 'Tea ticket')
check('the upload is saved and linked to its booking', !!tea && /^\/files\/sample\/[0-9a-f]{16}\.pdf$/.test(tea.File) && tea['Linked to'] === 'bk-0002')
check('the uploaded file is served', (await fetch(`${base}${tea.File}`)).ok)
await page.screenshot({ path: `${out}/docs.png` })

// The menu shows whether each uploaded file is saved on this phone, and saves the rest in one tap.
await page.evaluate(() => caches.delete('documents'))
await fetch(`${base}/api/readiness`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Tandem-Who': 'Sam' }, body: JSON.stringify({ at: new Date().toISOString(), rows: [{ key: 'home', status: 'ok', detail: 'Opened from Home Screen' }, { key: 'map', status: 'fix', detail: 'Towns and main roads only' }, { key: 'alerts', status: 'fix', detail: 'Off on this phone' }] }) })
await page.getByRole('button', { name: /^Menu/ }).first().click()
await menu.getByRole('button', { name: /^Ready for no signal/ }).click()
const ready = menu
await ready.getByText('0 of 1 saved').waitFor()
check('the menu shows the other phone readiness', await ready.getByText("Sam's phone: 2 to fix").isVisible() && await ready.getByRole('listitem').getByText('Off on this phone', { exact: true }).last().isVisible())
await ctx.setOffline(true)
await ready.getByText('Connect to save files').waitFor()
check('offline, Save files is off and says to connect', await ready.getByRole('button', { name: 'Save files' }).isDisabled())
await ctx.setOffline(false)
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/profile-files-before.png` })
await ready.getByRole('button', { name: 'Save files' }).click()
await ready.getByText('Files saved on this phone').waitFor()
await page.waitForTimeout(300)
const posted = await (await fetch(`${base}/api/readiness`)).json()
check('the menu posts this phone readiness summary', posted.Alex?.rows?.some((r) => r.key === 'files' && r.status === 'ok'))
check('Save files saves the file and says so', await ready.getByRole('status').getByText('1 file saved on this phone').isVisible() && await ready.getByText('1 of 1').isVisible())
await page.screenshot({ path: `${out}/profile-files-after.png` })
await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Close' }).click()

// Money lists every cost, and each one opens what it pays for.
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Money`)
await page.waitForTimeout(800)
const teaCost = page.getByRole('button', { name: /^Tea ceremony in Gion, \$84/ })
check('Money keeps each cost behind its category', !(await teaCost.isVisible()))
const shut = page.getByRole('button', { name: /Show items$/ })
while (await shut.count()) await shut.first().click()
check('and one tap shows them', await teaCost.isVisible())
await teaCost.click()
check('a cost opens the plan it pays for', await page.getByRole('dialog', { name: 'Activity details' }).isVisible())
await page.keyboard.press('Escape')
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Money`)
await page.waitForTimeout(600)

// Plan days show the weather, typical marked as typical.
await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
await page.waitForTimeout(800)
// On a phone the weather sits in the grown tile of the day you're on, so step through a few days.
let typical = false
for (let d = 0; d < 4 && !typical; d++) {
  await page.getByRole('button', { name: new RegExp(`^Day ${d}, `) }).first().click()
  await page.waitForTimeout(500)
  typical = await page.locator('main:visible').getByText('Typical').first().isVisible().catch(() => false)
}
check('plan days show the weather', typical)
await page.screenshot({ path: `${out}/plan-weather.png` })
await page.close()

// On the trip: the map's day sheet leads, with the weather warning, tonight's bed and tomorrow.
const trip = await ctx.newPage()
trip.on('pageerror', (e) => errors.push(String(e)))
await trip.goto(`${base}/?now=2027-04-12T00:00:00Z`)
await trip.waitForTimeout(1200)
const header = trip.locator('[data-sheet-header]')
check('on the trip the app opens on the map, on today', await header.getByText(/^Day 2 · /).isVisible())
check('the tab bar stays', await trip.getByRole('navigation', { name: 'Main' }).isVisible())
const today = trip.locator('[data-sheet-body]')
check('the day warns about rough weather with the Plan B', await today.getByText(/Plan B is Walk the Philosopher Path/).isVisible())
check('the day says where you sleep', await today.getByRole('region', { name: 'Tonight' }).isVisible())
await trip.screenshot({ path: `${out}/today.png`, fullPage: false })
await trip.getByRole('button', { name: /^Day 3, / }).first().click()
check('the next day is one tap away, marked typical', (await header.getByText(/^Day 3 · /).isVisible()) && (await header.getByText('Typical').isVisible()))
await trip.screenshot({ path: `${out}/tomorrow.png` })
await trip.getByRole('button', { name: /^Day 2, / }).first().click()

// Celsius, from the menu.
await trip.getByRole('button', { name: /^Menu/ }).first().click()
await trip.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /^Display/ }).click()
await trip.getByRole('radio', { name: '°C' }).click()
await trip.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Close' }).click()
await trip.waitForTimeout(400)
const temps = (await header.textContent()) ?? ''
check('temperatures switch to Celsius', /20°\s*\/\s*11°/.test(temps), temps)

// Booked shows the documents, and which work with no signal. The old Wallet address still works.
await trip.goto(`${base}/?now=2027-04-12T00:00:00Z#Wallet`)
await trip.waitForTimeout(600)
check('Booked shows a ticket\'s document', await trip.getByRole('button', { name: /Tea ticket/ }).isVisible())
check('Booked shows offline status for cached and link-only documents', await trip.getByRole('button', { name: /Tea ticket.*Offline/ }).isVisible() && await trip.getByRole('button', { name: /Hotel Kyoto confirmation.*Needs signal/ }).isVisible())
check('its header agrees with link-only document status', await trip.getByText(/2 links need signal/).isVisible())
await trip.screenshot({ path: `${out}/wallet.png` })

// Wide screen
const wide = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'America/Los_Angeles' })
await wide.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const w = await wide.newPage()
await w.goto(`${base}/?now=2027-03-01T18:00:00Z#Bookings`)
await w.getByRole('button', { name: 'Alex' }).click()
await w.getByRole('button', { name: /Book next, one at a time/ }).click()
await w.waitForTimeout(500)
await w.screenshot({ path: `${out}/wide-book-next.png` })
const box = await w.getByRole('dialog', { name: 'Book next' }).boundingBox()
check('on a wide screen Book next floats in the middle', box.width <= 600 && box.x > 300, `${Math.round(box.x)},${Math.round(box.width)}`)

check('no page errors', errors.length === 0, errors.join(' | '))
await browser.close()
