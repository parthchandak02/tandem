// The view-only copy at /view: it works with no password, shows the trip, hides private details
// and every edit control, and the server refuses every change and every private route.
// Run with: sh scripts/e2e.sh view
import { chromium } from 'playwright'
const view = `http://127.0.0.1:${process.env.VIEW_PORT}`
const owner = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }

// Give the sample trip something private to hide, through the owner's API.
const set = async (tab, rowId, column, newValue) => {
  const cur = (await (await fetch(`${owner}/api/trips/sample`)).json()).tabs[tab].find((r) => r.ID === rowId)[column] ?? ''
  await fetch(`${owner}/api/trips/sample/changes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who: 'Alex', changes: [{ id: crypto.randomUUID(), op: 'set', tab, rowId, column, newValue, oldValue: cur, at: new Date().toISOString() }] }) })
}
await set('Bookings', 'bk-0002', 'Confirmation', 'TEA9921')
await set('Itinerary', 'it-0005', 'Notes', 'Booking ref TEA9921. Call +81 75 555 0101.')
await set('Flights', 'fl-0001', 'Seat', '42K')

// The server side: reads only, private routes gone, private details stripped.
const doc = await (await fetch(`${view}/view/api/trips/sample`)).json()
const text = JSON.stringify(doc)
check('the trip is readable with no password', doc.tabs?.Itinerary?.length > 0)
check('booking codes, seats and phone numbers are not in what the server sends', !/TEA9921|42K|555 0101/.test(text))
check('spending is not sent', doc.tabs.Expenses.length === 0)
const post = await fetch(`${view}/view/api/trips/sample/changes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
check('changes are refused', post.status === 405)
for (const path of ['/view/api/people', '/view/api/readiness', '/view/api/resolve-link?url=https://example.com', '/view/api/trips/sample/google-photos/st-0001', '/api/people', '/api/readiness', '/files/x.pdf', '/photos/looks/a.png']) {
  const res = await fetch(view + path)
  check(`private route closed: ${path}`, res.status === 404, String(res.status))
}
const page = await fetch(`${view}/view`)
check('the page asks search engines to stay away', (await page.text()).includes('noindex') && page.headers.get('x-robots-tag')?.includes('noindex'))

// The main address, as the password gate sends it to people without the password.
const rootDoc = await fetch(`${view}/api/trips/sample`)
check('the main address answers reads view-only too', rootDoc.headers.get('x-tandem-view') === '1' && !/TEA9921|42K|555 0101/.test(await rootDoc.text()))
check('the main address refuses changes', (await fetch(`${view}/api/trips/sample/changes`, { method: 'POST', body: '{}' })).status === 405)

// The app.
const browser = await chromium.launch()
{
  // Without the password, the main address opens straight into view-only, with a way to sign in.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', (e) => errors.push(e.message))
  const posts = []; p.on('request', (r) => r.method() !== 'GET' && posts.push(r.url()))
  let reloads = 0; p.on('framenavigated', (f) => f === p.mainFrame() && reloads++)
  await p.goto(`${view}/?now=2027-03-01T18:00:00Z#Plan`)
  await p.getByRole('region', { name: 'Day 2' }).waitFor({ timeout: 15000 })
  await p.waitForTimeout(1500)
  check('main address: opens view-only with no name picker', !(await p.getByRole('button', { name: 'Alex' }).count()) && await p.getByText('View only').isVisible())
  check('main address: one load, no reload', reloads === 1, String(reloads))
  check('main address: sign in link', (await p.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')) === '/__gate/login?next=/')
  check('main address: remembers view-only', (await p.evaluate(() => localStorage.getItem('tandemMode'))) === 'view')
  check('main address: no add button', !(await p.getByRole('button', { name: 'Add something' }).isVisible()))
  check('main address: sent nothing but reads', posts.length === 0, posts.join(' '))
  check('main address: no page errors', !errors.length, errors.join(' | '))
  await ctx.close()
}
for (const [w, viewport] of [['phone', { width: 390, height: 844 }], ['wide', { width: 1280, height: 820 }]]) {
  const ctx = await browser.newContext({ viewport })
  const p = await ctx.newPage()
  const errors = []; p.on('pageerror', (e) => errors.push(e.message))
  const posts = []; p.on('request', (r) => r.method() !== 'GET' && r.url().startsWith(view) && posts.push(r.url()))
  await p.goto(`${view}/view?now=2027-03-01T18:00:00Z#Plan`)
  await p.getByRole('region', { name: 'Day 2' }).waitFor({ timeout: 15000 })
  check(`${w}: opens with no name picker`, !(await p.getByRole('button', { name: 'Alex' }).count()))
  check(`${w}: says it is view only`, await p.getByText('View only').isVisible())
  check(`${w}: no add button, ticks or add-to-day box`, !(await p.getByRole('button', { name: 'Add something' }).isVisible()) && !(await p.getByRole('button', { name: /^Mark done/ }).count()) && !(await p.getByLabel('Add something to Day 2').isVisible()))
  await p.getByRole('region', { name: 'Day 2' }).getByText('Tea ceremony in Gion').click()
  const sheet = p.getByRole('dialog')
  await sheet.waitFor()
  check(`${w}: details open, with no Edit or Mark done`, !(await sheet.getByRole('button', { name: 'Edit' }).isVisible()) && !(await sheet.getByRole('button', { name: /Mark (not )?done/ }).isVisible()))
  check(`${w}: no Manage, email, code to copy, documents or last edited`, !(await sheet.getByRole('link', { name: /Manage|Open email/ }).count()) && !(await sheet.getByRole('button', { name: /^Copy confirmation/ }).count()) && !(await sheet.getByText(/Last edited by/).count()))
  check(`${w}: the booking code in notes is masked`, (await sheet.textContent()).includes('••••••') && !(await sheet.textContent()).includes('TEA9921'))
  await p.keyboard.press('Escape'); await p.waitForTimeout(400)
  await p.evaluate(() => { location.hash = 'Lists' }); await p.waitForTimeout(800)
  check(`${w}: To do shows bookings but no Book or Mark booked`, !(await p.getByRole('button', { name: /^Book$|Mark booked/ }).count()))
  await p.evaluate(() => { location.hash = 'Money' }); await p.waitForTimeout(500)
  check(`${w}: Money says it is private`, await p.getByText('Private in the view-only copy').isVisible())
  await p.getByRole('button', { name: 'Search', exact: true }).click()
  await p.getByLabel('Search this trip').fill('tea')
  check(`${w}: search works`, await p.getByRole('button', { name: /Tea ceremony/ }).first().isVisible())
  await p.keyboard.press('Escape')
  check(`${w}: the page sent nothing but reads`, posts.length === 0, posts.join(' '))
  check(`${w}: no page errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}
await browser.close()
