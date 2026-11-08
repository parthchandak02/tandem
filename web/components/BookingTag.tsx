// A booking's deadline as one word in a coloured tag, so a list of bookings scans at a glance.
import type { Tag } from '../../shared/booking'

const TONES: Record<Tag['tone'], string> = {
  late: 'bg-hot text-white',
  soon: 'bg-sun/30 text-ink',
  later: 'bg-line/60 text-muted',
  done: 'bg-teal text-on-teal',
}

export function BookingTag({ tag }: { tag: Tag | null }) {
  if (!tag) return null
  return <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-bold ${TONES[tag.tone]}`}>{tag.text}</span>
}
