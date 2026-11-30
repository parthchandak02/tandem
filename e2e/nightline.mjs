// A stay over two nights: on a wide screen a gold thread with one or two loops joins its night rows across the gap, and it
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
check('this browser has scroll timelines', await p.evaluate(() => CSS.supports('animation-timeline: scroll()')))
// Where the line's ends are, compared with the rows they should meet.
const probe = () => p.evaluate(() => {
  const pager = document.querySelector('[data-day-pager]')
  const rows = [...pager.querySelectorAll('[data-night]')].filter((r) => r.dataset.nightAt === '1' || r.dataset.nightAt === '2').map((r) => { const b = r.getBoundingClientRect(); return { at: r.dataset.nightAt, mid: b.top + b.height / 2, right: b.right, left: b.left } })
  const stubs = [...pager.querySelectorAll('[data-threads] [data-thread="stub"]')].slice(0, 2).map((s) => { const b = s.getBoundingClientRect(); return { top: b.top + 1, left: b.left, right: b.right } })
  // The vertical piece that shows: its line clipped by its box.
  const vis = [...pager.querySelectorAll('[data-threads] .overflow-hidden')].slice(0, 2).map((box) => {
    const bb = box.getBoundingClientRect(); const lb = box.querySelector('.night-line').getBoundingClientRect()
    const top = Math.max(bb.top, lb.top), bottom = Math.min(bb.bottom, lb.bottom)
    return bottom > top ? { top, bottom } : null
  }).filter(Boolean)
  const loops = pager.querySelectorAll('[data-threads] [data-thread="loop"]').length
  return { rows, stubs, vis, loops }
})
const near = (a, b) => Math.abs(a - b) <= 2
const verify = async (label) => {
  const { rows, stubs, vis, loops } = await probe()
  check(`${label}: at most two loops on the thread`, loops <= 2, String(loops))
  const [r1, r2] = rows
  const ok = rows.length === 2 && stubs.length === 2 && near(stubs[0].top, r1.mid) && near(stubs[1].top, r2.mid) && near(stubs[0].left, r1.right) && near(stubs[1].right, r2.left)
    && vis.length === 1 && near(vis[0].top, Math.min(r1.mid, r2.mid)) && near(vis[0].bottom, Math.max(r1.mid, r2.mid))
  check(`${label}: the line meets both night rows`, ok, JSON.stringify({ rows: rows.map((r) => Math.round(r.mid)), stubs: stubs.map((s) => Math.round(s.top)), vis: vis.map((v) => [Math.round(v.top), Math.round(v.bottom)]) }))
}
await verify('at rest')
// Scroll Day 2's column only, without letting any code redraw anything.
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
