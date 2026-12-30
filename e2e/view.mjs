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
  check(`${w}: no add button, ticks or add-to-day button`, !(await p.getByRole('button', { name: 'Add something' }).isVisible()) && !(await p.getByRole('button', { name: /^Mark done/ }).count()) && !(await p.getByRole('button', { name: 'Add to this day' }).first().isVisible()))
  // Signed out, the site stays simple (Parth, 16 Dec 2026): plans show but open nothing, and the
  // Plan, as a list or a map, is all there is.
  await p.getByRole('region', { name: 'Day 2' }).getByText('Tea ceremony in Gion').click({ force: true })
  await p.waitForTimeout(500)
  check(`${w}: tapping a plan opens nothing`, !(await p.getByRole('dialog').count()))
  check(`${w}: the private booking code is nowhere on the page`, !(await p.content()).includes('TEA9921'))
  const tabs = await p.locator('a[href^="#"]:visible').allTextContents()
  check(`${w}: only the Plan, as a list or a map`, tabs.join(',') === (w === 'phone' ? 'Map' : 'List,Map') && !(await p.getByRole('navigation', { name: 'Main' }).count()), tabs.join(','))
  await p.evaluate(() => { location.hash = 'Money' }); await p.waitForTimeout(600)
  check(`${w}: an old link to Money lands on the plan`, await p.getByRole('region', { name: 'Day 2' }).count() > 0 && !(await p.getByText('Private in the view-only copy').isVisible()))
  check(`${w}: no search or clothes chips`, !(await p.getByRole('button', { name: 'Search', exact: true }).isVisible()) && !(await p.getByRole('button', { name: /^What to wear/ }).first().isVisible()))
  check(`${w}: the page sent nothing but reads`, posts.length === 0, posts.join(' '))
  check(`${w}: no page errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}
{
  // Signed out, a day opens with its photo (Parth, 30 Dec 2026), or its drawing when it has none,
  // and nothing on it opens. A stand-in picture is added on the way; the server is left alone.
  for (const [w, viewport, colorScheme] of [['phone', { width: 390, height: 844 }, 'dark'], ['wide', { width: 1280, height: 820 }, 'light']]) {
    const ctx = await browser.newContext({ viewport, colorScheme, serviceWorkers: 'block' })
    await ctx.addInitScript(() => localStorage.setItem('dayCard', '"drawing"'))
    await ctx.route(/\/api\/trips\/sample(\?|$)/, async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      for (const row of body.tabs.Places) if (row.ID === 'pl-fushimi') Object.assign(row, { Photo: '/photos/test/a.jpg', 'Photo credit': 'Test hills, CC0' })
      await route.fulfill({ response: res, json: body })
    })
    await ctx.route(/\/photos\/test\//, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><rect width="960" height="540" fill="#9cc3cf"/><path d="M0 400 260 160 480 380 700 120 960 390V540H0Z" fill="#4c6b58"/></svg>' }))
    const p = await ctx.newPage()
    await p.goto(`${view}/?now=2027-03-01T18:00:00Z#Plan`)
    await p.getByRole('region', { name: 'Day 2' }).waitFor({ timeout: 15000 })
    await p.getByRole('button', { name: /^Day 2, / }).first().click()
    await p.waitForTimeout(1200)
    const card = (n) => p.locator(`section[aria-label="Day ${n}"] [data-day-card]`)
    check(`${w}: a day shows its photo, whatever was chosen here before`, await card(2).locator('img[src="/photos/test/a.jpg"]').count() === 1 && await card(2).locator('img.drawing').count() === 0)
    check(`${w}: the photo is credited`, await card(2).getByText('Test hills, CC0').isVisible())
    check(`${w}: a day with no photo keeps its drawing`, await card(4).locator('img.drawing').count() > 0)
    check(`${w}: there is nothing to tap on it`, await card(2).getByRole('button').count() === 0)
    await p.screenshot({ path: `local/shots/view-photos-${w}.png` })
    await ctx.close()
  }
}
await browser.close()
