// The live map. Everything on it comes from props, so screens only say what to show.
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { FeatureCollection, LineString } from 'geojson'
import type { GeoJSONSource, Map as MlMap, Marker } from 'maplibre-gl'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { dayStops, driveTime, flightArcs, tripLegs, tripPins, type FlightArc, type Lines, type Pin } from '../../shared/map'
import type { Place, Trip } from '../../shared/trip'
import { PMTiles, Protocol } from 'pmtiles'
import { journalStyle, pinColours } from '../lib/mapStyle'
import { tiles } from '../lib/offlineMap'
import { getTheme, isDark } from '../lib/theme'
import { saveView, savedView, type Basemap } from '../lib/prefs'

export type LegTap = { kind: 'drive'; key: string; day: number } | { kind: 'flight'; id: string }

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
  fit: Pick<Place, 'id' | 'lat' | 'lng'>[]
  padding: { top: number; bottom: number; left?: number }
  visible: boolean
  onPin: (pin: Pin) => void
  onLeg: (leg: LegTap) => void
  basemap: Basemap
  linzKey: string
  /** A small map inside a page (a day's map on the Plan): no saved view, no locate button, two
   * fingers to move it so the page still scrolls, and it closes its map when it goes away. */
  mini?: boolean
}

const SHOW_TIME_MIN = 5 // Shorter hops would only clutter the line.

const gentle = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900)

function routeData(trip: Trip, lines: Lines, day: number | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: tripLegs(trip).map((leg) => ({
      type: 'Feature',
      properties: { active: day === leg.day, faded: day !== null && day !== leg.day, key: leg.key, day: leg.day, time: (lines[leg.key]?.minutes ?? 0) >= SHOW_TIME_MIN ? driveTime(lines[leg.key].minutes) : '' },
      geometry: {
        type: 'LineString',
        // A leg with no saved road yet still shows, as a straight line.
        coordinates: lines[leg.key]?.coords ?? [[leg.from.lng, leg.from.lat], [leg.to.lng, leg.to.lat]],
      },
    })),
  }
}

function flightData(arcs: FlightArc[], day: number | null): { lines: FeatureCollection; planes: FeatureCollection; airports: FeatureCollection } {
  const faded = (arc: FlightArc) => day !== null && arc.day !== day
  const ends = new Map<string, { at: [number, number]; faded: boolean }>()
  for (const arc of arcs) {
    for (const [code, at] of [[arc.from, arc.coords[0]], [arc.to, arc.coords.at(-1)!]] as const) {
      ends.set(code, { at, faded: (ends.get(code)?.faded ?? true) && faded(arc) })
    }
  }
  const point = (coordinates: [number, number], properties: object) => ({ type: 'Feature' as const, properties, geometry: { type: 'Point' as const, coordinates } })
  return {
    lines: { type: 'FeatureCollection', features: arcs.map((a) => ({ type: 'Feature', properties: { faded: faded(a), id: a.id }, geometry: { type: 'LineString', coordinates: a.coords } })) },
    planes: { type: 'FeatureCollection', features: arcs.map((a) => point(a.middle, { bearing: a.bearing, label: a.label, faded: faded(a), id: a.id })) },
    airports: { type: 'FeatureCollection', features: [...ends].map(([code, e]) => point(e.at, { code, faded: e.faded })) },
  }
}

/** Draws a map marker, since MapLibre needs its icons as pictures. */
function paint(size: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size * 2
  const g = canvas.getContext('2d')!
  g.scale(2, 2)
  draw(g)
  return g.getImageData(0, 0, size * 2, size * 2)
}
const BED = 'M3 18v-7M3 14h18v4M21 14v-1a3 3 0 0 0-3-3H10v4M6.5 11.5h.01'
const PLANE = 'M12 2c1 0 1.6 1 1.6 2.4V9l7.4 4.6v2l-7.4-2.3v4.4l2.4 1.8v1.5L12 20l-4 1v-1.5l2.4-1.8v-4.4L3 15.600v-2L10.400 9V4.400C10.400 3 11 2 12 2Z'
const stayIcon = (fill: string, edge: string, glyph?: string) => paint(26, (g) => {
  g.fillStyle = fill
  g.strokeStyle = edge
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(2, 2, 22, 22, 5)
  g.fill()
  g.stroke()
  if (!glyph) return
  g.strokeStyle = glyph
  g.lineCap = g.lineJoin = 'round'
  g.lineWidth = 2
  g.translate(4, 4)
  g.scale(0.75, 0.75)
  g.stroke(new Path2D(BED))
})
const planeIcon = (fill: string, edge: string) => paint(26, (g) => {
  g.translate(1, 1)
  g.lineJoin = 'round'
  g.lineWidth = 3
  g.strokeStyle = edge
  g.fillStyle = fill
  g.stroke(new Path2D(PLANE))
  g.fill(new Path2D(PLANE))
})

function pinData(pins: Pin[], trip: Trip, day: number | null): FeatureCollection {
  const stays = new Set(pins.filter((p) => p.stay).map((p) => p.place.id))
  const order = day === null ? [] : dayStops(trip, day).filter((p) => !stays.has(p.id)).map((p) => p.id)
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
          // Stays number the trip, zoomed out. In a day, stops number the order and the bed needs none.
          label: day === null ? String(pin.days[0] ?? '') : at >= 0 ? String(at + 1) : '',
          look: pin.stay ? (pin.state === 'booked' ? 'stay-booked' : 'stay') : pin.state,
          order: pin.days[0] ?? 0,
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

export const MapView = forwardRef<MapHandle, Props>(function MapView({ trip, lines, activeDay, fit, padding, visible, onPin, onLeg, basemap, linzKey, mini = false }, ref) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MlMap | null>(null)
  const started = useRef(false)
  const first = useRef(true)
  const [ready, setReady] = useState(false)
  const restored = useRef(false)
  const dayRef = useRef(activeDay)
  dayRef.current = activeDay
  const [marked, setMarked] = useState<Place | null>(null)
  const marker = useRef<Marker | null>(null)
  const pins = useMemo(() => tripPins(trip), [trip])
  const arcs = useMemo(() => flightArcs(trip), [trip])
  const pinRef = useRef(pins)
  pinRef.current = pins
  const tap = useRef(onPin)
  tap.current = onPin
  const legTap = useRef(onLeg)
  legTap.current = onLeg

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
      const { Map, addProtocol, setWorkerUrl, AttributionControl, GeolocateControl } = await import('maplibre-gl')
      setWorkerUrl(workerUrl)
      const protocol = new Protocol({ metadata: true })
      protocol.add(new PMTiles(tiles))
      addProtocol('pmtiles', protocol.tile)
      const dark = isDark()
      const c = pinColours(dark)
      // Where you left off, but only for the day the sheet shows now: a view saved on another day
      // left the map somewhere else while the sheet said today (26 Nov 2026).
      const saved = mini ? null : savedView()
      const view = saved && saved.day === dayRef.current ? saved : null
      restored.current = !!view
      const m = new Map({ container: box.current!, style: journalStyle(dark), attributionControl: false, ...(view ? { center: [view.lng, view.lat] as [number, number], zoom: view.zoom } : { bounds: [[167.3, -45.9], [174.2, -42]] as [[number, number], [number, number]] }), transformConstrain: (center, zoom) => ({ center, zoom }), dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: mini })
      m.touchZoomRotate.disableRotation()
      if (!mini) m.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right')
      m.addControl(new AttributionControl({ compact: true }), 'top-right')
      m.on('load', () => {
        m.addImage('stay', stayIcon(c.stay, c.halo), { pixelRatio: 2 })
        m.addImage('stay-booked', stayIcon(c.ok, c.halo), { pixelRatio: 2 })
        m.addImage('bed', stayIcon(c.stay, c.halo, c.onPin), { pixelRatio: 2 })
        m.addImage('plane', planeIcon(c.flight, c.halo), { pixelRatio: 2 })
        m.addSource('world', { type: 'geojson', data: '/map/world-land.json' })
        // The saved map stops at the trip's edge. This outline keeps the rest of the world under the flights.
        m.addLayer({ id: 'world', type: 'fill', source: 'world', maxzoom: 6, paint: { 'fill-color': c.land, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 1, 5.5, 0] } }, m.getStyle().layers[1]?.id)
        m.addSource('flights', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addSource('planes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addSource('airports', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addSource('pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.halo, 'line-width': ['case', ['get', 'active'], 8, 5], 'line-opacity': ['case', ['get', 'faded'], 0.15, 0.75] } })
        m.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'active'], 1, 0] }, paint: { 'line-color': ['case', ['get', 'active'], c.today, c.route], 'line-width': ['case', ['get', 'active'], 5, 3], 'line-opacity': ['case', ['get', 'faded'], 0.25, 1] } })
        // Flat labels at the middle of each drive: text bent along a winding road often can't be placed.
        m.addSource('route-times', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        m.addLayer({ id: 'route-times', type: 'symbol', source: 'route-times', layout: { 'text-field': ['get', 'time'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-offset': [0, -1], 'text-allow-overlap': true }, paint: { 'text-color': c.ink, 'text-halo-color': c.halo, 'text-halo-width': 2.5 } })
        m.addLayer({ id: 'flights', type: 'line', source: 'flights', layout: { 'line-cap': 'round' }, paint: { 'line-color': c.flight, 'line-width': 2.5, 'line-dasharray': [1, 2.2], 'line-opacity': ['case', ['get', 'faded'], 0.2, 1] } })
        m.addLayer({ id: 'airports', type: 'circle', source: 'airports', paint: { 'circle-radius': 4.5, 'circle-color': c.halo, 'circle-stroke-color': c.flight, 'circle-stroke-width': 2, 'circle-opacity': ['case', ['get', 'faded'], 0.2, 1], 'circle-stroke-opacity': ['case', ['get', 'faded'], 0.2, 1] } })
        m.addLayer({ id: 'airport-codes', type: 'symbol', source: 'airports', layout: { 'text-field': ['get', 'code'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': c.flight, 'text-halo-color': c.halo, 'text-halo-width': 1.5, 'text-opacity': ['case', ['get', 'faded'], 0.25, 1] } })
        m.addLayer({ id: 'planes', type: 'symbol', source: 'planes', layout: { 'icon-image': 'plane', 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'icon-opacity': ['case', ['get', 'faded'], 0.2, 1] } })
        // Names go under the pins, and a whole-trip view leaves them off until there is room.
        m.addLayer({
          id: 'pin-names', type: 'symbol', source: 'pins', filter: ['all', ['get', 'named'], ['any', ['get', 'focused'], ['>=', ['zoom'], 7.5]]],
          layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-optional': true },
          paint: { 'text-color': c.ink, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
        })
        // Things to do are round and stays are square. Zoomed out, only the stays and the route show.
        const stops = ['all', ['!', ['get', 'stay']], ['any', ['get', 'focused'], ['>=', ['zoom'], 8.5]]] as never
        m.addLayer({
          id: 'pins', type: 'circle', source: 'pins', filter: ['all', ['get', 'active'], stops] as never,
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 7, 10, 10, 13, 12],
            'circle-color': look({ booked: c.ok, free: c.pin, todo: c.halo, optional: c.halo }, c.pin) as never,
            'circle-stroke-color': look({ todo: c.today, optional: c.quiet }, c.halo) as never,
            'circle-stroke-width': 2.5,
          },
        })
        m.addLayer({
          id: 'pin-numbers', type: 'symbol', source: 'pins', filter: ['all', ['get', 'active'], ['get', 'focused'], stops] as never,
          layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true },
          paint: { 'text-color': look({ todo: c.today, optional: c.quiet }, c.onPin) as never },
        })
        m.addLayer({
          id: 'stays', type: 'symbol', source: 'pins', filter: ['all', ['get', 'stay'], ['>=', ['zoom'], 4]] as never,
          layout: {
            'icon-image': ['case', ['get', 'focused'], 'bed', ['==', ['get', 'look'], 'stay-booked'], 'stay-booked', 'stay'] as never,
            'icon-allow-overlap': true, 'icon-ignore-placement': true,
            'symbol-sort-key': ['get', 'order'],
            'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true,
          },
          paint: { 'text-color': c.onPin, 'icon-opacity': ['case', ['get', 'active'], 1, 0.35], 'text-opacity': ['case', ['get', 'active'], 1, 0.35] },
        })
        for (const layer of ['stays', 'pins', 'route', 'flights', 'planes']) {
          m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'))
          m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''))
        }
        m.on('click', (e) => {
          const hit = m.queryRenderedFeatures([[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], { layers: ['stays', 'pins'] })[0]
          const pin = pinRef.current.find((p) => p.place.id === hit?.properties?.id)
          if (pin) return tap.current(pin)
          // Lines are thin, so a tap anywhere close counts.
          const line = m.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ['planes', 'flights', 'route'] })[0]
          if (!line) return
          if (line.layer.id === 'route') legTap.current({ kind: 'drive', key: line.properties.key, day: Number(line.properties.day) })
          else legTap.current({ kind: 'flight', id: line.properties.id })
        })
        // The credit stays one tap away instead of sitting open over the map.
        m.getContainer().querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show')
        if (!mini) m.on('moveend', () => {
          const c = m.getCenter()
          saveView({ lng: c.lng, lat: c.lat, zoom: m.getZoom(), day: dayRef.current })
        })
        setReady(true)
      })
      map.current = m
      if (!mini && (import.meta.env.DEV || new URLSearchParams(location.search).has('debug'))) Object.assign(window, { tandemMap: m })
    })()
  }, [visible])

  // Each map holds a WebGL context and phones allow only a few, so a closed day map lets go of its own.
  useEffect(() => () => {
    map.current?.remove()
    map.current = null
    started.current = false
  }, [])

  // The map's colours are set when it starts, so a switch to dark mode restarts the screen.
  useEffect(() => {
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    const restart = () => getTheme() === 'auto' && location.reload()
    scheme.addEventListener('change', restart)
    return () => scheme.removeEventListener('change', restart)
  }, [])

  useEffect(() => {
    if (!ready || !map.current) return
    const route = routeData(trip, lines, activeDay)
    ;(map.current.getSource('route') as GeoJSONSource).setData(route)
    ;(map.current.getSource('route-times') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: route.features.flatMap((f) => {
        const coords = (f.geometry as LineString).coordinates
        return f.properties?.active && f.properties.time ? [{ type: 'Feature' as const, properties: { time: f.properties.time }, geometry: { type: 'Point' as const, coordinates: coords[Math.floor(coords.length / 2)] } }] : []
      }),
    })
    ;(map.current.getSource('pins') as GeoJSONSource).setData(pinData(pins, trip, activeDay))
    const f = flightData(arcs, activeDay)
    ;(map.current.getSource('flights') as GeoJSONSource).setData(f.lines)
    ;(map.current.getSource('planes') as GeoJSONSource).setData(f.planes)
    ;(map.current.getSource('airports') as GeoJSONSource).setData(f.airports)
  }, [ready, trip, lines, activeDay, pins, arcs])

  // Waits a moment so it lands after the fit that runs when the tab appears.
  useEffect(() => {
    const m = map.current
    if (!ready || !m || !marked || !visible) return
    const timer = setTimeout(() => {
      void import('maplibre-gl').then(({ Marker }) => {
        marker.current?.remove()
        marker.current = new Marker({ color: pinColours(isDark()).today }).setLngLat([marked.lng, marked.lat]).addTo(m)
        m.flyTo({ center: [marked.lng, marked.lat], zoom: 13, duration: gentle(), offset: [((padding.left ?? 48) - 48) / 2, (padding.top - padding.bottom) / 2] })
      })
    }, 450)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, marked, visible])

  // Aerial photos sit under our routes and pins, with the map's own labels lifted above them.
  // Topo adds hill shading and contour lines from free elevation data. Both need signal.
  useEffect(() => {
    const m = map.current
    if (!ready || !m) return
    for (const id of ['aerial', 'hillshade', 'contour-lines', 'contour-labels']) if (m.getLayer(id)) m.removeLayer(id)
    for (const id of ['aerial', 'dem', 'contours']) if (m.getSource(id)) m.removeSource(id)
    const above = 'route-glow'
    if (basemap === 'aerial' && linzKey) {
      m.addSource('aerial', { type: 'raster', tileSize: 256, maxzoom: 20, tiles: [`https://basemaps.linz.govt.nz/v1/tiles/aerial/3857/{z}/{x}/{y}.webp?api=${linzKey}`], attribution: '<a href="https://www.linz.govt.nz/copyright">LINZ CC BY 4.0</a>, <a href="https://basemaps.linz.govt.nz/@attribution">Imagery Basemap contributors</a>' })
      m.addLayer({ id: 'aerial', type: 'raster', source: 'aerial' }, above)
      for (const l of m.getStyle().layers) if (l.type === 'symbol' && (l as { source?: string }).source === 'protomaps') m.moveLayer(l.id, above)
    }
    if (basemap === 'topo') {
      void import('maplibre-contour').then(async ({ default: mlcontour }) => {
        const maplibre = await import('maplibre-gl')
        const dem = new mlcontour.DemSource({ url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', encoding: 'terrarium', maxzoom: 13, worker: true })
        dem.setupMaplibre(maplibre)
        if (m.getSource('dem')) return
        const credit = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain data sources</a>'
        m.addSource('dem', { type: 'raster-dem', encoding: 'terrarium', tiles: [dem.sharedDemProtocolUrl], maxzoom: 13, tileSize: 256, attribution: credit })
        m.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': isDark() ? '#000000' : '#5d6650' } }, above)
        m.addSource('contours', { type: 'vector', maxzoom: 15, tiles: [dem.contourProtocolUrl({ thresholds: { 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100] }, contourLayer: 'contours', elevationKey: 'ele', levelKey: 'level' })] })
        const ink = pinColours(isDark()).quiet
        m.addLayer({ id: 'contour-lines', type: 'line', source: 'contours', 'source-layer': 'contours', minzoom: 11, paint: { 'line-color': ink, 'line-opacity': 0.45, 'line-width': ['match', ['get', 'level'], 1, 1, 0.5] } }, above)
        m.addLayer({ id: 'contour-labels', type: 'symbol', source: 'contours', 'source-layer': 'contours', minzoom: 12, filter: ['>', ['get', 'level'], 0], layout: { 'symbol-placement': 'line', 'text-size': 10, 'text-field': ['concat', ['number-format', ['get', 'ele'], {}], ' m'], 'text-font': ['Noto Sans Medium'] }, paint: { 'text-color': ink, 'text-halo-color': pinColours(isDark()).halo, 'text-halo-width': 1 } }, above)
      })
    }
  }, [ready, basemap, linzKey])

  const fitKey = `${fit.map((p) => p.id).join()}|${padding.top}|${padding.bottom}|${padding.left}`
  useEffect(() => {
    const m = map.current
    if (!ready || !m || !fit.length || !visible) return
    // Reopening where you left off: the first fit would undo that.
    if (first.current && restored.current) {
      first.current = false
      return
    }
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
