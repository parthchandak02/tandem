// A new version appears while the app is open. Run with PORT set; pass BUILD_NEXT as a command that
// publishes a newer build while the page waits.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
import fs from 'node:fs'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
await page.goto(`${base}/?now=2027-03-01T00:00:00Z#Plan`)
await page.getByRole('button', { name: 'Alex' }).click()
await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active))
await page.waitForTimeout(1500)
check('no prompt while up to date', !(await page.getByRole('alertdialog').isVisible()))

// Two more pages wait for the same new version: one that misses the browser's only signal that a
// new version took over, as a phone still starting or asleep can, and one signed out with no
// offline app. Both used to stay old for good, with no prompt.
const missed = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
await missed.addInitScript(() => {
  const sw = navigator.serviceWorker
  const listen = sw.addEventListener.bind(sw)
  sw.addEventListener = (type, ...rest) => { if (type !== 'controllerchange') listen(type, ...rest) }
})
await missed.goto(`${base}/?now=2027-03-01T00:00:00Z#Plan`)
await missed.getByRole('button', { name: 'Alex' }).click()
await missed.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active))
const signedOut = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
await signedOut.goto(`http://127.0.0.1:${process.env.VIEW_PORT ?? 8797}/#Plan`)
await signedOut.waitForTimeout(1500)
for (const p of [missed, signedOut]) await p.evaluate(() => window.dispatchEvent(new Event('pointerdown')))
check('no prompt on either while up to date', !(await missed.getByRole('alertdialog').isVisible()) && !(await signedOut.getByRole('alertdialog').isVisible()))

// Versions are told apart by the minute they were built.
const { built } = JSON.parse(fs.readFileSync('dist/version.json', 'utf8'))
while (new Date().toISOString().slice(0, 16).replace('T', ' ') === built) await page.waitForTimeout(1000)
execSync(process.env.BUILD_NEXT, { stdio: 'ignore' })
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
const pill = page.getByRole('alertdialog').getByRole('button', { name: 'Update now' })
await pill.waitFor({ timeout: 20000 })
check('coming back to the app puts the new version up front', await page.getByRole('heading', { name: 'New version ready' }).isVisible())
await page.screenshot({ path: 'local/shots/update.png' })
const before = await page.evaluate(() => performance.timeOrigin)
await pill.click()
await page.waitForFunction((t) => performance.timeOrigin !== t, before, { timeout: 15000 }).catch(() => {})
await page.waitForTimeout(1500)
check('a tap reloads into it', (await page.evaluate(() => performance.timeOrigin)) !== before)
check('the prompt has gone', !(await pill.isVisible()))

await missed.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()))
await missed.waitForTimeout(3000)
for (const [name, p] of [['a page that missed the takeover', missed], ['a signed-out page', signedOut]]) {
  const from = await p.evaluate(() => performance.timeOrigin)
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const update = p.getByRole('button', { name: 'Update now' })
  await update.waitFor({ timeout: 10000 }).catch(() => {})
  check(`${name} gets the prompt on coming back`, await update.isVisible())
  await update.click({ timeout: 2000 }).catch(() => {})
  await p.waitForFunction((t) => performance.timeOrigin !== t, from, { timeout: 15000 }).catch(() => {})
  await p.waitForTimeout(2000)
  check(`${name} is up to date after the tap`, (await p.evaluate(() => performance.timeOrigin)) !== from && !(await update.isVisible()))
}
await browser.close()
