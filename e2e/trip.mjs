// Trip screen, swipe pages, editing and a two-phone conflict. Run: PORT=8796 node e2e/trip.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const url = base + '/?now=2027-04-12T00:00:00Z#Plan'
const out = process.env.SHOTS ?? 'local/shots'
fs.mkdirSync(out, { recursive: true })
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1 }
const doc = async () => (await fetch(`${base}/api/trips/sample`)).json()
const item = (d, id) => d.tabs.Itinerary.find((r) => r.ID === id)

const openRow = (p, text) => p.locator('li button:not([aria-pressed]):visible', { hasText: text }).first().click()

const browser = await chromium.launch()
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const open = async (name, scheme = 'light') => {
  const ctx = await browser.newContext({ ...phone, colorScheme: scheme })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => check(`page error: ${e.message}`, false))
  await page.goto(url)
  await page.getByRole('button', { name }).click()
  await page.getByRole('heading', { name: 'Temples and tofu' }).waitFor()
  return { ctx, page }
}

const { ctx, page } = await open('Alex')
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/trip-light.png` })
check('opens on the current day', (await page.locator('[aria-current="true"]').getAttribute('aria-label')).startsWith('Day 2'))

const swipeDay = (i) => page.evaluate((i) => {
  const el = document.querySelector('[data-day-pager]')
  el.scrollTo({ left: el.clientWidth * i })
}, i)
await swipeDay(3)
await page.waitForFunction(() => document.querySelector('[aria-current="true"]')?.getAttribute('aria-label').startsWith('Day 3'))
check('swiping to the next day moves the strip', true)
await page.getByRole('button', { name: /^Day 2/ }).click()
await page.waitForFunction(() => document.querySelector('[aria-current="true"]')?.getAttribute('aria-label').startsWith('Day 2'))
check('tapping the strip moves the day', true)

await openRow(page, 'Tea ceremony in Gion')
const dialog = page.getByRole('dialog')
await dialog.waitFor()
await dialog.getByText('2 of 2').waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: `${out}/sheet-swipe.png` })
await dialog.evaluate((d) => { d.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })) })
await dialog.getByText('1 of 2').waitFor()
check('swiping inside an open activity moves to the next one', true)
await page.keyboard.press('ArrowRight')
await dialog.getByText('2 of 2').waitFor()
check('arrow keys page on a laptop', true)

const tea = dialog.getByRole('article', { name: 'Tea ceremony in Gion' })
await tea.getByRole('button', { name: 'Edit' }).click()
await tea.getByLabel('Notes').fill('Wear clean socks.')
await tea.getByLabel('Start').click()
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/sheet-edit.png` })
check('a note saves on blur, with no Save button', item(await doc(), 'it-0005').Notes === 'Wear clean socks.')
await page.keyboard.press('Escape')

await page.getByRole('region', { name: 'Day 2' }).getByRole('button', { name: 'Add to this day' }).click()
const addSheet = page.getByRole('dialog', { name: 'Add' })
check('adding from a day starts on that day', await addSheet.getByRole('button', { name: /^Day: Day 2,/ }).isVisible())
await addSheet.getByLabel('What', { exact: true }).fill('Matcha at Ippodo')
await addSheet.getByRole('button', { name: 'Add', exact: true }).last().click()
await page.getByRole('button', { name: /Matcha at Ippodo/ }).first().waitFor()
await page.waitForTimeout(600)
const added = (await doc()).tabs.Itinerary.find((r) => r.Plan === 'Matcha at Ippodo')
check('a new item lands with a generated ID', /^it-/.test(added?.ID ?? ''))

// Two phones, same field. The second to sync gets the banner.
const b = await open('Sam')
await b.page.waitForTimeout(500)
await b.ctx.setOffline(true)
await openRow(page, 'Tea ceremony in Gion')
await tea.getByRole('button', { name: 'Edit' }).click()
await tea.getByLabel('Start').fill('15:00')
await tea.getByLabel('End').click()
await page.waitForTimeout(600)
await page.keyboard.press('Escape')
const bDialog = b.page.getByRole('dialog')
await openRow(b.page, 'Tea ceremony in Gion')
const bTea = bDialog.getByRole('article', { name: 'Tea ceremony in Gion' })
await bTea.getByRole('button', { name: 'Edit' }).click()
await bTea.getByLabel('Start').fill('14:00')
await bTea.getByLabel('End').click()
await b.page.waitForTimeout(300)
await b.page.keyboard.press('Escape')
await b.page.mouse.click(195, 20) // A native time picker can swallow Escape; the backdrop closes the sheet
await bDialog.waitFor({ state: 'hidden' })
await b.ctx.setOffline(false)
await b.page.evaluate(() => window.dispatchEvent(new Event('online')))
await b.page.getByText('Alex changed Start to 15:00').waitFor()
await b.page.screenshot({ path: `${out}/conflict.png` })
check('the second person sees who changed it', true)
check('the first edit stands until someone chooses', item(await doc(), 'it-0005').Start === '15:00')
await b.page.getByRole('button', { name: 'Use mine' }).click()
await b.page.waitForTimeout(800)
const final = item(await doc(), 'it-0005')
check('Use mine wins and is stamped', final.Start === '14:00' && final['Updated by'] === 'Sam')

await ctx.close(); await b.ctx.close()

const reorder = await open('Alex')
const rDialog = reorder.page.getByRole('dialog')
await openRow(reorder.page, 'Tea ceremony in Gion')
await rDialog.waitFor()
const rTea = rDialog.getByRole('article', { name: 'Tea ceremony in Gion' })
await rTea.getByRole('button', { name: 'Edit' }).click()
await rTea.getByLabel('Start').fill('07:00')
await rTea.getByLabel('Notes').click()
await reorder.page.waitForTimeout(500)
await reorder.page.screenshot({ path: `${out}/sheet-edit-reordered.png` })
const stayedOnStartEdit = await rDialog.getByRole('article', { name: 'Tea ceremony in Gion' }).getByRole('button', { name: 'Done editing' }).isVisible()
check('editing Start time keeps the same activity open in edit mode', stayedOnStartEdit)
if (stayedOnStartEdit) {
  await rDialog.getByRole('button', { name: /^Day:/ }).click()
  await reorder.page.getByRole('option', { name: /^Day 3,/ }).click()
  await reorder.page.waitForTimeout(500)
  check(
    'moving to another day keeps the same activity open in edit mode',
    await rDialog.getByRole('article', { name: 'Tea ceremony in Gion' }).getByRole('button', { name: 'Done editing' }).isVisible(),
  )
}
await reorder.page.keyboard.press('Escape')
await rDialog.waitFor({ state: 'hidden' })
await reorder.ctx.close()
const dark = await open('Sam', 'dark')
await dark.page.waitForTimeout(400)
await dark.page.screenshot({ path: `${out}/trip-dark.png` })
await browser.close()
