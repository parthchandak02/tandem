// Scrolls a row into view once its screen has drawn it, and flashes it so the eye lands on it.
// Rows mark themselves with data-row="<row id>", or data-row-ids when one row stands for several.
// About four seconds, so a screen that loads its code the first time it opens still gets there.
const TRIES = 240
const SETTLE = 20
/** Lists fold their rows; this asks the list holding a row to open it first. */
export const REVEAL_EVENT = 'tandem:reveal'
const FLASH_MS = 2200

/** The last row asked for, so a list that only mounts after the jump can still open it. */
export const lastReveal = { id: '', at: 0 }

export function reveal(rowId: string) {
  lastReveal.id = rowId
  lastReveal.at = Date.now()
  window.dispatchEvent(new CustomEvent(REVEAL_EVENT, { detail: rowId }))
  let tries = 0
  const look = () => {
    const find = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.getClientRects().length)
    // The thing itself first; after a moment, the row that stands for it.
    const el = find(`[data-row="${CSS.escape(rowId)}"]`) ?? (tries > SETTLE ? find(`[data-row-ids~="${CSS.escape(rowId)}"]`) : undefined)
    // A hidden tab has no size yet, so keep looking until the row is really on screen.
    if (!el) {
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
