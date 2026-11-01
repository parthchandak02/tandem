// Tandem's own map: warm paper land and teal water, so it reads as part of the Journal look.
// Past the edge of the saved area the background shows, so it matches the sea.
// Fonts and icons are served by the app itself, so the map keeps its labels with no signal.
import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps'
import type { StyleSpecification } from 'maplibre-gl'

export const SOURCE_URL = 'pmtiles://south-island'

const LIGHT: Partial<Flavor> = {
  background: '#a8d8d3', earth: '#f4eddf', water: '#a8d8d3', glacier: '#ffffff', sand: '#efe2c0', beach: '#efe2c0',
  park_a: '#dbe7c5', park_b: '#d3e2bb', wood_a: '#d3e2bb', wood_b: '#c9dbae', scrub_a: '#e4e6c6', scrub_b: '#dde2bc',
  highway: '#ffc689', highway_casing_early: '#e9a765', highway_casing_late: '#e9a765',
  major: '#ffffff', major_casing_early: '#e4d9c2', major_casing_late: '#e4d9c2',
  minor_a: '#fffaf0', minor_b: '#fffaf0', minor_casing: '#e4d9c2', other: '#fffaf0', link: '#fffaf0',
  buildings: '#e7dcc6', city_label: '#10304a', city_label_halo: '#f4eddf', subplace_label: '#456073', subplace_label_halo: '#f4eddf',
  state_label: '#456073', state_label_halo: '#f4eddf', ocean_label: '#2d7f7a',
  roads_label_major: '#456073', roads_label_major_halo: '#ffffff', roads_label_minor: '#6a8291', roads_label_minor_halo: '#ffffff',
}

const DARK: Partial<Flavor> = {
  background: '#0d4150', earth: '#16293a', water: '#0d4150', glacier: '#c9dde4', sand: '#2b3a3f', beach: '#2b3a3f',
  park_a: '#1c3a38', park_b: '#1a3a35', wood_a: '#1a3a35', wood_b: '#183831', scrub_a: '#203a39', scrub_b: '#1e3938',
  city_label: '#eaf4f6', city_label_halo: '#16293a', subplace_label: '#a9c2cc', subplace_label_halo: '#16293a',
  state_label: '#a9c2cc', state_label_halo: '#16293a', ocean_label: '#6fd8cf',
}

export function journalStyle(dark: boolean): StyleSpecification {
  const name = dark ? 'dark' : 'light'
  const flavor = { ...namedFlavor(name), ...(dark ? DARK : LIGHT) }
  const root = location.origin
  return {
    version: 8,
    glyphs: `${root}/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${root}/map/sprites/${name}`,
    sources: {
      protomaps: {
        type: 'vector',
        url: SOURCE_URL,
        attribution: '<a href="https://openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://protomaps.com">Protomaps</a>',
      },
    },
    layers: layers('protomaps', flavor, { lang: 'en' }),
  }
}
