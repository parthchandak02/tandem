// A new version appears while the app is open. Run with PORT set; pass BUILD_NEXT as a command that
// publishes a newer build while the page waits.
import { chromium } from 'playwright'
import { execSync } from 'node:child_process'
const base = `http://127.0.0.1:${process.env.PORT ?? 8796}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
await page.goto(`${base}/?now=2027-03-01T00:00:00Z#Plan`)
await page.getByRole('button', { name: 'Alex' }).click()
await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active))
await page.waitForTimeout(1500)
check('no prompt while up to date', !(await page.getByRole('alertdialog').isVisible()))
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
await browser.close()
