// Draws every app icon from one picture: two peaks, a sun, and two travellers on a trail.
// The picture fills the square because iPhone and Android cut their own corners.
// Run: node scripts/icons.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'

const art = `
<rect width="1024" height="1024" fill="#efe6d2"/>
<circle cx="536" cy="286" r="124" fill="#d99a2b"/>
<path d="M430 790 720 300l304 400v324H430z" fill="#4c7d56"/>
<path d="M720 300l84 110-49-25-35 40-30-40-39 25z" fill="#fbf5e6"/>
<path d="M0 800 340 200l340 600v224H0z" fill="#23301f"/>
<path d="M340 200l92 162-52-32-40 50-44-48-48 32z" fill="#fbf5e6"/>
<path d="M0 770c200-70 420 60 1024-40v294H0z" fill="#2f5d3a"/>
<path d="M372 1044c190-84-70-136 150-196 110-30 60-58 100-82" fill="none" stroke="#fbf5e6" stroke-width="36" stroke-linecap="round"/>
<circle cx="520" cy="849" r="34" fill="#d99a2b" stroke="#23301f" stroke-width="10"/>
<circle cx="420" cy="948" r="34" fill="#b5451b" stroke="#23301f" stroke-width="10"/>`

const svg = (rx) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><clipPath id="c"><rect width="1024" height="1024" rx="${rx}"/></clipPath><g clip-path="url(#c)">${art}</g></svg>\n`

fs.writeFileSync('public/icon.svg', svg(180))
const browser = await chromium.launch()
const png = async (size, rx, file) => {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg(rx)}`)
  await page.screenshot({ path: file, omitBackground: true })
  await page.close()
}
await png(180, 0, 'public/apple-touch-icon.png')
await png(192, 0, 'public/icon-192.png')
await png(512, 0, 'public/icon-512.png')
await png(32, 180, 'public/favicon-32.png')
await png(48, 180, '/tmp/favicon-48.png')
await browser.close()

// A .ico file can hold a PNG directly, which keeps this free of image libraries.
const data = fs.readFileSync('/tmp/favicon-48.png')
const head = Buffer.alloc(22)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(1, 4)
head[6] = 48
head[7] = 48
head.writeUInt16LE(1, 10)
head.writeUInt16LE(32, 12)
head.writeUInt32LE(data.length, 14)
head.writeUInt32LE(22, 18)
fs.writeFileSync('public/favicon.ico', Buffer.concat([head, data]))
