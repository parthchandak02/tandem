// Tandem's own map: Trail Map paper by day, Night Sky after dark.
// Past the edge of the saved area the background shows, so it matches the sea.
// Fonts and icons are served by the app itself, so the map keeps its labels with no signal.
import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps'
import type { StyleSpecification } from 'maplibre-gl'

export const SOURCE_URL = 'pmtiles://south-island'

const LIGHT: Partial<Flavor> = {
  background: '#a9c6c2', earth: '#efe6d2', water: '#a9c6c2', glacier: '#fbf5e6', sand: '#e6d9b8', beach: '#e6d9b8',
  park_a: '#cfd8b4', park_b: '#c9d4ac', wood_a: '#c3d0a6', wood_b: '#bbca9c', scrub_a: '#d9dcb9', scrub_b: '#d3d8b0',
  highway: '#d9a15a', highway_casing_early: '#c9b990', highway_casing_late: '#c9b990',
  major: '#fbf5e6', major_casing_early: '#c9b990', major_casing_late: '#c9b990',
  minor_a: '#fbf5e6', minor_b: '#fbf5e6', minor_casing: '#d5c9ac', other: '#fbf5e6', link: '#fbf5e6',
  buildings: '#d5c9ac', city_label: '#23301f', city_label_halo: '#efe6d2', subplace_label: '#5d6650', subplace_label_halo: '#efe6d2',
  state_label: '#5d6650', state_label_halo: '#efe6d2', ocean_label: '#4a6f6a',
  roads_label_major: '#5d6650', roads_label_major_halo: '#fbf5e6', roads_label_minor: '#6f7760', roads_label_minor_halo: '#fbf5e6',
}

const DARK: Partial<Flavor> = {
  background: '#080d22', earth: '#141a3c', water: '#080d22', glacier: '#2a3263', sand: '#1c2348', beach: '#1c2348',
  park_a: '#182247', park_b: '#182247', wood_a: '#1a2650', wood_b: '#1a2650', scrub_a: '#171f44', scrub_b: '#171f44',
  highway: '#3d4688', highway_casing_early: '#141a3c', highway_casing_late: '#141a3c',
  major: '#2a3263', major_casing_early: '#141a3c', major_casing_late: '#141a3c',
  minor_a: '#232b5a', minor_b: '#232b5a', minor_casing: '#141a3c', other: '#232b5a', link: '#232b5a', buildings: '#1f2750',
  city_label: '#eef0ff', city_label_halo: '#0b1026', subplace_label: '#a4abd6', subplace_label_halo: '#0b1026',
  state_label: '#a4abd6', state_label_halo: '#0b1026', ocean_label: '#7ee8d4',
  roads_label_major: '#a4abd6', roads_label_major_halo: '#0b1026', roads_label_minor: '#8a92c2', roads_label_minor_halo: '#0b1026',
}

/** Colours for what Tandem draws on top of the base map. */
export const pinColours = (dark: boolean) =>
  dark
    ? { route: '#7ee8d4', today: '#ff5fa2', pin: '#7ee8d4', stay: '#ffd166', onPin: '#071226', halo: '#0b1026', ink: '#eef0ff', quiet: '#a4abd6' }
    : { route: '#2f5d3a', today: '#b5451b', pin: '#2f5d3a', stay: '#23301f', onPin: '#fbf5e6', halo: '#fbf5e6', ink: '#23301f', quiet: '#5d6650' }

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
