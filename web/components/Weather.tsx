// Weather pieces: a sky icon, a gentle loading animation, a one-line chip and a fuller panel.
// A typical reading always says "Typical", so it's never mistaken for a forecast.
import { clock } from '../../shared/time'
import { look, mainReading, rainOdds, temp, weatherLine, type TempUnit, type WeatherLook, type WeatherReading } from '../../shared/weather'
import { useTripWeather } from '../lib/weather'
import { Icon } from './Icon'
import { Info } from './Info'

const SUN = <g className="text-sun"><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" /><path d="M12 3v2M12 19v2M5.6 5.6 7 7M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4 7 17M17 7l1.4-1.4" /></g>
const CLOUD = (y = 0) => <path transform={`translate(0 ${y})`} d="M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 11a3.5 3.5 0 0 0 0 7Z" fill="var(--card)" />

/** A small sky drawn in the app's own line style. */
export function SkyIcon({ kind, size = 24 }: { kind: WeatherLook; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'sun' && SUN}
      {kind === 'partly' && <><g transform="translate(-3 -3) scale(.8)">{SUN}</g>{CLOUD(1)}</>}
      {kind === 'cloud' && CLOUD(-1)}
      {kind === 'fog' && <path d="M4 9h16M6 13h12M4 17h16" />}
      {kind === 'rain' && <>{CLOUD(-3)}<path className="text-teal" d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" /></>}
      {kind === 'snow' && <>{CLOUD(-3)}<path className="text-teal" d="M8 19h.01M12 21h.01M16 19h.01" strokeWidth={3} /></>}
      {kind === 'storm' && <>{CLOUD(-3)}<path className="text-sun" d="m12 16-2 3h3l-2 3" /></>}
    </svg>
  )
}

/** Shown the first time weather is fetched: a sun peeking out from a drifting cloud. */
export function WeatherLoading({ label = 'Checking the weather' }: { label?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm font-semibold text-muted">
      <span className="relative inline-block size-7">
        <span className="weather-sun absolute inset-0"><SkyIcon kind="sun" size={28} /></span>
        <span className="weather-cloud absolute inset-0"><svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">{CLOUD(2)}</svg></span>
      </span>
      {label}
    </p>
  )
}

/** "☀ 72° / 54°", with "Typical" when it isn't a forecast. */
export function WeatherChip({ reading, unit, light = false }: { reading: WeatherReading; unit: TempUnit; light?: boolean }) {
  const sky = look(reading)
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-bold ${light ? 'bg-black/25 text-white backdrop-blur-sm' : 'bg-paper'}`} title={weatherLine(reading, unit)}>
      <SkyIcon kind={sky.look} size={16} />
      {temp(reading.high, unit)}<span className="opacity-70">/ {temp(reading.low, unit)}</span>
      {reading.kind === 'typical' && <span className="font-semibold opacity-75">Typical</span>}
    </span>
  )
}

/** A day's weather, one slim line per place: sky, high and low, how likely rain is, and where. A day
 * that crosses the mountains has two climates, so both show. */
export function WeatherRows({ date, note = '' }: { date: string; note?: string }) {
  const { weather, loading, unit } = useTripWeather()
  const readings = weather?.days[date] ?? []
  if (!readings.length) return loading ? <span className="shimmer block h-7 w-full rounded-full opacity-60" /> : note ? <span className="block text-[13px] font-semibold text-muted">{note}</span> : null
  return (
    <span className="grid gap-0.5">
      {readings.map((r) => (
        <span key={r.name} className="flex min-h-7 items-center gap-2 text-[13px] font-semibold text-muted" title={weatherLine(r, unit)}>
          <span className="text-ink"><SkyIcon kind={look(r).look} size={22} /></span>
          <span className="text-[16px] font-bold whitespace-nowrap text-ink tabular-nums">{temp(r.high, unit)} <span className="font-semibold text-muted">/ {temp(r.low, unit)}</span></span>
          {r.rainChance !== null && (
            <span className={`inline-flex items-center gap-0.5 whitespace-nowrap ${r.rainChance >= 50 ? 'text-teal' : ''}`}><Icon name="drop" size={13} filled={r.rainChance >= 50} />{r.kind === 'typical' ? rainOdds(r.rainChance) : `${r.rainChance}%`}</span>
          )}
          <span className="ml-auto min-w-0 truncate">{r.name}</span>
        </span>
      ))}
      {readings.some((r) => r.kind === 'typical') && <span className="text-[12px] leading-4 font-medium text-muted">Typical for these dates, not a forecast</span>}
    </span>
  )
}

/** Every reading for a day, with sunrise, sunset and the honest source line. */
export function WeatherPanel({ readings, unit, typicalYears }: { readings: WeatherReading[]; unit: TempUnit; typicalYears: string }) {
  if (!readings.length) return null
  const first = readings[0]
  const typical = readings.some((r) => r.kind === 'typical')
  return (
    <div className="grid gap-2">
      {readings.map((r) => (
        <div key={r.name} className="flex items-center gap-3">
          <SkyIcon kind={look(r).look} size={30} />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-muted">{r.name}</p>
            <p className="leading-snug font-bold">{weatherLine(r, unit)}</p>
          </div>
        </div>
      ))}
      <p className="flex flex-wrap items-center gap-x-2 text-[13px] font-medium text-muted">
        {[first.sunrise && `Sunrise ${clock(first.sunrise)}`, first.sunset && `sunset ${clock(first.sunset)}`, first.uv !== null && first.uv >= 6 ? `UV ${Math.round(first.uv)}` : ''].filter(Boolean).join(' · ')}
        <Info label="About this weather">{typical ? `Too far out for a forecast, so this is typical weather: the two weeks around the date, averaged over ${typicalYears}. A real forecast replaces it 16 days before.` : 'Forecast from Open-Meteo, checked once a day.'}</Info>
      </p>
    </div>
  )
}

/** A day's weather on a photo header: the reading when there is one, a shimmer while it loads, else the note. */
export function DayWeather({ date, note }: { date: string; note: string }) {
  const { weather, loading, unit } = useTripWeather()
  const r = mainReading(weather, date)
  if (r) return <WeatherChip reading={r} unit={unit} light />
  if (loading) return <span className="shimmer inline-block h-6 w-24 rounded-full opacity-60" />
  return note ? <span>· {note}</span> : null
}
