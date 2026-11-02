// Appearance. The class is first set by a small script in index.html, before anything is drawn.
export type Theme = 'auto' | 'light' | 'dark'

export const getTheme = (): Theme => (localStorage.getItem('theme') as Theme | null) ?? 'auto'
export const isDark = () => document.documentElement.classList.contains('dark')

/** Restarts the page, because the map's colours are set when it starts. */
export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  location.reload()
}
