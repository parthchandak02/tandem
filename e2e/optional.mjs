// Optional plans: added from a day or the Add sheet, kept in their own list under the timeline,
// moved onto the timeline with +, and back with Undo. On a phone and a wide screen.
// Run with: sh scripts/e2e.sh optional
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const doc = async () => (await fetch(`${base}/api/trips/sample`)).json()
const row = async (plan) => (await doc()).tabs.Itinerary.find((r) => r.Plan === plan)
const browser = await chromium.launch()
for (const [w, viewport] of [['phone', { width: 390, height: 844 }], ['wide', { width: 1280, height: 820 }]]) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
  const page = await ctx.newPage()
  const errors = []; page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
  await page.getByRole('button', { name: 'Alex' }).click()
  await page.getByRole('button', { name: /^Day 2,/ }).click()
  await page.waitForTimeout(800)
  const day = page.getByRole('region', { name: 'Day 2' })
  const list = day.getByRole('region', { name: 'Optional' })
  check(`${w}: the sample's optional stroll sits in the list, off the timeline`, await list.getByText('Riverside stroll').isVisible() && !(await day.getByRole('button', { name: /Mark done: Riverside stroll/ }).count()))

  const plan = `Bamboo grove ${w}`
  await day.getByRole('button', { name: 'Add to this day' }).click()
  await page.getByLabel('What', { exact: true }).fill(plan)
  await page.getByRole('dialog', { name: 'Add' }).getByRole('radio', { name: 'Optional', exact: true }).click()
  await page.getByRole('dialog', { name: 'Add' }).getByRole('button', { name: 'Add', exact: true }).last().click()
  await page.waitForTimeout(700)
  check(`${w}: Optional adds it to the list`, (await row(plan))?.Status === 'Optional' && await list.getByText(plan).isVisible())

  await list.getByRole('button', { name: `Add ${plan} to the day` }).click()
  await page.waitForTimeout(700)
  check(`${w}: + puts it on the timeline`, (await row(plan)).Status === 'No booking' && await day.getByRole('button', { name: new RegExp(`Mark done: ${plan}`) }).isVisible())
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await page.waitForTimeout(700)
  check(`${w}: Undo sends it back to the list`, (await row(plan)).Status === 'Optional')

  await list.getByRole('button', { name: new RegExp(`^${plan}`) }).click()
  await page.getByRole('dialog').waitFor()
  check(`${w}: tapping it opens its details`, await page.getByRole('dialog').getByText(plan).first().isVisible())
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)

  const typed = `Night market ${w}`
  await page.getByRole('button', { name: 'Add something' }).click()
  await page.getByLabel('What', { exact: true }).fill(typed)
  await page.getByRole('dialog', { name: 'Add' }).getByRole('radio', { name: 'Optional', exact: true }).click()
  await page.getByRole('dialog', { name: 'Add' }).getByRole('button', { name: 'Add', exact: true }).last().click()
  await page.waitForTimeout(700)
  check(`${w}: the Add sheet can add it as optional`, (await row(typed))?.Status === 'Optional')
  check(`${w}: no page errors`, !errors.length, errors.join(' | '))
  await ctx.close()
}
await browser.close()
