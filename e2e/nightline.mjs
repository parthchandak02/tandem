// A stay over two nights: on a wide screen a hand-drawn gold thread with one or two loops joins its night rows across the gap, and it
// stays on both rows while either day scrolls or the days swipe, with no code running to redraw it.
// Run with: sh scripts/e2e.sh nightline
import { chromium } from 'playwright'
const base = `http://127.0.0.1:${process.env.PORT}`
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1 }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1500, height: 520 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' })
await ctx.addInitScript(() => localStorage.setItem('seenIntro', 'true'))
const p = await ctx.newPage()
const errors = []; p.on('pageerror', (e) => errors.push(e.message))
await p.goto(`${base}/?now=2027-03-01T18:00:00Z#Plan`)
await p.getByRole('button', { name: 'Alex' }).click()
await p.waitForTimeout(2500)
await p.getByRole('button', { name: /^Day 1,/ }).first().click()
await p.waitForTimeout(1500)
// Where the drawn stroke reaches, compared with the rows it should join. The stroke is one hand-drawn
// path redrawn after scrolling, so its box should run from one night row's middle to the other's.
const probe = () => p.evaluate(() => {
  const pager = document.querySelector('[data-day-pager]')
  const rows = [...pager.querySelectorAll('[data-night]')].filter((r) => r.dataset.nightAt === '1' || r.dataset.nightAt === '2').map((r) => { const b = r.getBoundingClientRect(); return { mid: b.top + b.height / 2, right: b.right, left: b.left } })
  const strokes = [...document.querySelectorAll('[data-threads] [data-thread="stroke"]')].map((s) => { const b = s.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right } })
  return { rows, strokes }
})
const near = (a, b, d = 4) => Math.abs(a - b) <= d
const verify = async (label) => {
  const { rows, strokes } = await probe()
  const [r1, r2] = rows
  const s = strokes[0]
  // Nearly level rows get a small loop, which reaches a little past both ends (threadPoints).
  const d = r1 && r2 && Math.abs(r1.mid - r2.mid) < 46 ? 12 : 4
  const ok = rows.length === 2 && strokes.length >= 1 && near(s.top, Math.min(r1.mid, r2.mid), d) && near(s.bottom, Math.max(r1.mid, r2.mid), d)
    && near(s.left, Math.min(r1.right, r2.right), 12) && near(s.right, Math.max(r1.left, r2.left), 12)
  check(`${label}: the thread joins both night rows`, ok, JSON.stringify({ rows: rows.map((r) => Math.round(r.mid)), stroke: s && [Math.round(s.top), Math.round(s.bottom)] }))
}
await verify('at rest')
// Scroll each column on its own; the thread is redrawn on the next frame.
await p.locator('[data-day-pager] section[aria-label="Day 2"]').evaluate((el) => el.scrollTo(0, 260))
await p.waitForTimeout(150)
await verify('Day 2 scrolled')
await p.locator('[data-day-pager] section[aria-label="Day 1"]').evaluate((el) => el.scrollTo(0, 120))
await p.waitForTimeout(150)
await verify('Day 1 scrolled too')
await p.locator('[data-day-pager]').evaluate((el) => el.scrollBy(180, 0))
await p.waitForTimeout(200)
await verify('swiped sideways')
check('no page errors', !errors.length, errors.join(' | '))
await browser.close()
