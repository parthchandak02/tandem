import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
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
