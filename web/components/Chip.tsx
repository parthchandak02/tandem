// Status and Energy keep the colours of the original sheet's dropdowns, in both themes.
const STYLES: Record<string, [string, string]> = {
  'To book': ['#FFCFC8', '#8F0202'],
  Booked: ['#D3ECBB', '#0E5C3B'],
  Verify: ['#FFE49F', '#664C0C'],
  Optional: ['#E6E6E6', '#3C3C3C'],
  'No booking': ['#BEE0F6', '#0A4A96'],
  Skip: ['#E6CFF1', '#5A3185'],
  Easy: ['#D3ECBB', '#0E5C3B'],
  Moderate: ['#FFE49F', '#664C0C'],
  Hard: ['#FFCFC8', '#8F0202'],
}

export function Chip({ label }: { label: string }) {
  if (!label) return null
  const [bg, fg] = STYLES[label] ?? ['#E6E6E6', '#3C3C3C']
  return (
    <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: bg, color: fg }}>
      {label}
    </span>
  )
}
