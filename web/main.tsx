import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
// The map's own styles come before ours, which change its buttons, so they stay with the page
// even though the map code itself loads later.
import 'maplibre-gl/dist/maplibre-gl.css'
import './styles.css'

// navigator.standalone only exists on iPhone, where the Home Screen app needs its height set.
if ('standalone' in navigator && navigator.standalone) {
  const root = document.documentElement
  const fit = () => {
    const portrait = matchMedia('(orientation: portrait)').matches
    const [short, long] = [screen.width, screen.height].sort((a, b) => a - b)
    root.style.setProperty('--app-height', `${portrait ? long : short}px`)
  }
  fit()
  root.classList.add('ios-app')
  addEventListener('resize', fit)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Ask for the fonts now, while the trip loads, instead of when the first text draws: Inter first,
// since every screen needs it, then the headings. The Plan also uses the italic for the trip's
// name and the poster letters on each day.
const headings = ['800 1em "Fraunces Variable"']
if (/^#Plan\b/.test(location.hash)) headings.push('italic 620 1em "Fraunces Variable"', '1em "Bebas Neue"')
void document.fonts
  ?.load('500 1em "Inter Variable"')
  .catch(() => {})
  .then(() => Promise.all(headings.map((f) => document.fonts.load(f))))
  .catch(() => {})
