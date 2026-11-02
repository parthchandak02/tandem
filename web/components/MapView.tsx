// The live map. Everything on it comes from props, so screens only say what to show.
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { FeatureCollection } from 'geojson'
import type { GeoJSONSource, Map as MlMap, Marker } from 'maplibre-gl'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { dayStops, tripLegs, tripPins, type Lines, type Pin } from '../../shared/map'
import type { Place, Trip } from '../../shared/trip'
import { journalStyle, pinColours } from '../lib/mapStyle'
import { tiles } from '../lib/offlineMap'

export interface MapHandle {
  center: () => { lat: number; lng: number } | null
  focus: (place: Place) => void
  /** Flies to a place that may have no pin of its own and marks it. */
  mark: (place: Place) => void
}

interface Props {
  trip: Trip
  lines: Lines
  activeDay: number | null
  fit: Place[]
  padding: { top: number; bottom: number; left?: number }
  visible: boolean
  onPin: (pin: Pin) => void
}

const gentle = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900)

function routeData(trip: Trip, lines: Lines, day: number | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: tripLegs(trip).map((leg) => ({
      type: 'Feature',
      properties: { active: day === leg.day },
      geometry: {
        type: 'LineString',
        // A leg with no saved road yet still shows, as a straight line.
        coordinates: lines[leg.key]?.coords ?? [[leg.from.lng, leg.from.lat], [leg.to.lng, leg.to.lat]],
      },
    })),
  }
}

function pinData(pins: Pin[], trip: Trip, day: number | null): FeatureCollection {
  const order = day === null ? [] : dayStops(trip, day).map((p) => p.id)
  return {
    type: 'FeatureCollection',
    features: pins.map((pin) => {
      const at = order.indexOf(pin.place.id)
      const active = day === null || pin.days.includes(day)
      return {
        type: 'Feature',
        properties: {
          id: pin.place.id,
          name: pin.place.name,
          label: String(day !== null && at >= 0 ? at + 1 : (pin.days[0] ?? '')),
          look: pin.stay ? 'stay' : pin.state,
          stay: pin.stay,
          active,
          named: active && (day !== null || pin.stay),
          focused: day !== null,
        },
        geometry: { type: 'Point', coordinates: [pin.place.lng, pin.place.lat] },
      }
    }),
  }
}

const look = (values: Record<string, string>, other: string) => [
  'match', ['get', 'look'], ...Object.entries(values).flat(), other,
]

export const MapView = forwardRef<MapHandle, Props>(function MapView({ trip, lines, activeDay, fit, padding, visible, onPin }, ref) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MlMap | null>(null)
  const started = useRef(false)
  const first = useRef(true)
  const [ready, setReady] = useState(false)
  const [marked, setMarked] = useState<Place | null>(null)
  const marker = useRef<Marker | null>(null)
  const pins = useMemo(() => tripPins(trip), [trip])
  const pinRef = useRef(pins)
  pinRef.current = pins
  const tap = useRef(onPin)
  tap.current = onPin

  useImperativeHandle(ref, () => ({
    center: () => {
      const c = map.current?.getCenter()
      return c ? { lat: c.lat, lng: c.lng } : null
    },
    focus: (place) => map.current?.flyTo({ center: [place.lng, place.lat], zoom: 15, duration: gentle() }),
    mark: (place) => setMarked(place),
  }), [])

  // A hidden tab has no size, so the map starts the first time it is shown.
  useEffect(() => {
    if (!visible) return
    if (map.current) {
      map.current.resize()
      return
    }
    if (started.current || !box.current) return
    started.current = true
    void (async () => {
      const [{ Map, addProtocol, setWorkerUrl, AttributionControl, GeolocateControl }, { PMTiles, Protocol }] = await Promise.all([import('maplibre-gl'), import('pmtiles')])
      setWorkerUrl(workerUrl)
      const protocol = new Protocol({ metadata: true })
      protocol.add(new PMTiles(tiles))
      addProtocol('pmtiles', protocol.tile)
      const dark = matchMedia('(prefers-color-scheme: dark)').matches
      const c = pinColours(dark)
      const m = new Map({ container: box.current!, style: journalStyle(dark), attributionControl: false, bounds: [[167.3, -45.9], [174.2, -42]], dragRotate: false, pitchWithRotate: false, touchPitch: false })
      m.touchZoomRotate.disableRotation()
      m.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right')
      m.addControl(new AttributionControl({ compact: true }), 'top-right')
      m.on('load', () => {
        m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addSource('pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.halo, 'line-width': ['case', ['get', 'active'], 8, 5], 'line-opacity': 0.75 } })
        m.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'active'], 1, 0] }, paint: { 'line-color': ['case', ['get', 'active'], c.today, c.route], 'line-width': ['case', ['get', 'active'], 5, 3] } })
        // Names go under the pins, and a whole-trip view leaves them off until there is room.
        m.addLayer({
          id: 'pin-names', type: 'symbol', source: 'pins', filter: ['all', ['get', 'named'], ['any', ['get', 'focused'], ['>=', ['zoom'], 7.5]]],
          layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-optional': true },
          paint: { 'text-color': c.ink, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
        })
        m.addLayer({
          id: 'pins', type: 'circle', source: 'pins',
          layout: { 'circle-sort-key': ['case', ['get', 'stay'], 1, 0] },
          paint: {
            // Zoomed out, only the nights read as numbers; the rest shrink to dots so a busy town stays legible.
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, ['case', ['get', 'stay'], 10, 4], 9, ['case', ['get', 'stay'], 11, 6], 10, 11, 13, 13],
            'circle-color': look({ stay: c.stay, booked: c.pin, free: c.pin, todo: c.halo, optional: c.halo }, c.pin) as never,
            'circle-stroke-color': look({ todo: c.today, optional: c.quiet }, c.halo) as never,
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 6, 1.5, 10, 2.5],
            'circle-opacity': ['case', ['get', 'active'], 1, 0.3],
            'circle-stroke-opacity': ['case', ['get', 'active'], 1, 0.3],
          },
        })
        m.addLayer({
          id: 'pin-numbers', type: 'symbol', source: 'pins',
          filter: ['any', ['get', 'stay'], ['>=', ['zoom'], 9.5]],
          layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true },
          paint: { 'text-color': look({ todo: c.today, optional: c.quiet }, c.onPin) as never, 'text-opacity': ['case', ['get', 'active'], 1, 0.3] },
        })
        m.on('click', (e) => {
          const hit = m.queryRenderedFeatures([[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], { layers: ['pins'] })[0]
          const pin = pinRef.current.find((p) => p.place.id === hit?.properties?.id)
          if (pin) tap.current(pin)
        })
        // The credit stays one tap away instead of sitting open over the map.
        m.getContainer().querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show')
        setReady(true)
      })
      map.current = m
      if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { tandemMap: m })
    })()
  }, [visible])

  // The map's colours are set when it starts, so a switch to dark mode restarts the screen.
  useEffect(() => {
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    const restart = () => location.reload()
    scheme.addEventListener('change', restart)
    return () => scheme.removeEventListener('change', restart)
  }, [])

  useEffect(() => {
    if (!ready || !map.current) return
    ;(map.current.getSource('route') as GeoJSONSource).setData(routeData(trip, lines, activeDay))
    ;(map.current.getSource('pins') as GeoJSONSource).setData(pinData(pins, trip, activeDay))
  }, [ready, trip, lines, activeDay, pins])

  // Waits a moment so it lands after the fit that runs when the tab appears.
  useEffect(() => {
    const m = map.current
    if (!ready || !m || !marked || !visible) return
    const timer = setTimeout(() => {
      void import('maplibre-gl').then(({ Marker }) => {
        marker.current?.remove()
        marker.current = new Marker({ color: pinColours(matchMedia('(prefers-color-scheme: dark)').matches).today }).setLngLat([marked.lng, marked.lat]).addTo(m)
        m.flyTo({ center: [marked.lng, marked.lat], zoom: 13, duration: gentle(), offset: [((padding.left ?? 48) - 48) / 2, (padding.top - padding.bottom) / 2] })
      })
    }, 450)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, marked, visible])

  const fitKey = `${fit.map((p) => p.id).join()}|${padding.top}|${padding.bottom}|${padding.left}`
  useEffect(() => {
    const m = map.current
    if (!ready || !m || !fit.length || !visible) return
    const lngs = fit.map((p) => p.lng)
    const lats = fit.map((p) => p.lat)
    m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
      padding: { top: padding.top, bottom: padding.bottom, left: padding.left ?? 48, right: 48 },
      maxZoom: 12.5,
      duration: first.current ? 0 : gentle(),
    })
    first.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey, visible])

  // MapLibre sets its own position on this element, so the sizing lives on a wrapper.
  return (
    <div className="absolute inset-0 bg-paper">
      <div ref={box} className="size-full" data-testid="map" />
    </div>
  )
})
