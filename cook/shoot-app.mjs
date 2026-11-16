// Cook harness: screenshot Tandem shots with sample setup (intro dismissed, person Alex).
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const base = process.env.BASE || 'http://127.0.0.1:8833'
const out = process.argv[2] || 'cook/stills/r00'
const dark = process.argv.includes('--dark')
fs.mkdirSync(out, { recursive: true })

function cachedChromium() {
  for (const root of [join(homedir(), '.cache', 'ms-playwright'), '/opt/pw-browsers', '/opt/ms-playwright']) {
    if (!existsSync(root)) continue
    const dirs = readdirSync(root).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d))
      .sort((a, b) => Number(b.split('-').pop()) - Number(a.split('-').pop()))
    for (const d of dirs) {
      for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = join(root, d, rel)
        if (existsSync(p)) return p
      }
    }
  }
  return null
}

const NOW = process.env.NOW || '2027-04-12T09:00:00Z'
const shots = [
  { id: 'W01', hash: '#Wear', now: NOW, viewports: [[390, 844]], scheme: 'light' },
  { id: 'W02', hash: '#Wear', now: NOW, viewports: [[390, 844]], scheme: 'dark' },
  { id: 'W03', hash: '#Wear', now: NOW, viewports: [[1440, 900]], scheme: 'dark' },
  { id: 'W04', hash: '#Wear', now: NOW, viewports: [[390, 844]], scheme: 'light', pack: true },
  { id: 'W05', hash: '#Wear', now: NOW, viewports: [[390, 844]], scheme: 'dark', open: true },
]

function measure(page, width) {
  return page.evaluate((w) => {
    const overflow = document.documentElement.scrollWidth > w + 1
    const smallTaps = [...document.querySelectorAll('button, a, [role="button"], [role="radio"], [role="tab"]')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44)
      }).length
    const smallText = [...document.querySelectorAll('body *')]
      .filter((el) => {
        if (!el.childNodes.length) return false
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
        if (!hasText) return false
        const s = parseFloat(getComputedStyle(el).fontSize)
        return s > 0 && s < 14
      }).length
    const words = (document.body?.innerText || '').trim().split(/\s+/).filter(Boolean).length
    return { overflow, smallTaps, smallText, words }
  }, width)
}

let browser
try {
  browser = await chromium.launch()
} catch (err) {
  const exe = cachedChromium()
  if (!exe || !/Executable doesn't exist/.test(String(err))) throw err
  browser = await chromium.launch({ executablePath: exe })
}
const report = []
for (const shot of shots) {
  if (dark && shot.scheme !== 'dark') continue
  for (const [width, height] of shot.viewports) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 2,
      colorScheme: shot.scheme,
      timezoneId: 'America/Los_Angeles',
    })
    await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
    const page = await ctx.newPage()
    await page.goto(`${base}/?now=${shot.now}${shot.hash}`, { waitUntil: 'networkidle' })
    const alex = page.getByRole('button', { name: 'Alex' })
    if (await alex.count()) await alex.first().click()
    await page.waitForTimeout(2000)
    if (shot.pack) { await page.locator('section[aria-label="Packing list"]:visible').scrollIntoViewIfNeeded(); await page.waitForTimeout(400) }
    if (shot.open) { await page.locator('[data-day] button:visible').first().click(); await page.waitForTimeout(800) }
    const file = path.join(out, `${shot.id}-${width}${shot.scheme === 'dark' ? '-dark' : ''}.png`)
    await page.screenshot({ path: file })
    const m = width === 390 ? await measure(page, width) : null
    if (m) {
      console.log(`${shot.id}-${width}: overflow=${m.overflow} smallTaps=${m.smallTaps} smallText=${m.smallText} words=${m.words}`)
      report.push({ shot: shot.id, width, ...m })
    } else {
      console.log(`${shot.id}-${width}: saved`)
    }
    await ctx.close()
  }
}
await browser.close()
fs.writeFileSync(path.join(out, 'measures.json'), JSON.stringify(report, null, 2))
console.log('PASS stills in', out)
