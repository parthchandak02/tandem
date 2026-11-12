// Scrolls a row into view once its screen has drawn it, and flashes it so the eye lands on it.
// Rows mark themselves with data-row="<row id>".
const TRIES = 30
const FLASH_MS = 2200

export function reveal(rowId: string) {
  let tries = 0
  const look = () => {
    const el = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(rowId)}"]`)
    // A hidden tab has no size yet, so keep looking until the row is really on screen.
    if (!el || !el.getClientRects().length) {
      if (++tries < TRIES) requestAnimationFrame(look)
      return
    }
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' })
    el.classList.remove('found')
    void el.offsetWidth
    el.classList.add('found')
    setTimeout(() => el.classList.remove('found'), FLASH_MS)
  }
  requestAnimationFrame(look)
}
