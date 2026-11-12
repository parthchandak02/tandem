// Tandem's own map: Trail Map paper by day, the same map in sepia after dark.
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
  background: '#141a19', earth: '#3b2f1f', water: '#141a19', glacier: '#6b5b43', sand: '#463823', beach: '#463823',
  park_a: '#3a3220', park_b: '#3a3220', wood_a: '#3d3621', wood_b: '#3d3621', scrub_a: '#3a2f1f', scrub_b: '#3a2f1f',
  highway: '#94703c', highway_casing_early: '#2a2115', highway_casing_late: '#2a2115',
  major: '#6e5737', major_casing_early: '#2a2115', major_casing_late: '#2a2115',
  minor_a: '#55432b', minor_b: '#55432b', minor_casing: '#2a2115', other: '#55432b', link: '#55432b', buildings: '#463823',
  city_label: '#f3e7cd', city_label_halo: '#1f1810', subplace_label: '#bcab8a', subplace_label_halo: '#1f1810',
  state_label: '#bcab8a', state_label_halo: '#1f1810', ocean_label: '#8ea59c',
  roads_label_major: '#bcab8a', roads_label_major_halo: '#1f1810', roads_label_minor: '#a3926f', roads_label_minor_halo: '#1f1810',
  // Land cover paints over earth, so the sepia has to be set here too.
  landcover: { grassland: '#3b2f1e', barren: '#4a3b28', urban_area: '#463823', farmland: '#403320', glacier: '#6b5b43', scrub: '#3a2f1f', forest: '#352c1b' },
}

/** Colours for what Tandem draws on top of the base map. */
export const pinColours = (dark: boolean) =>
  dark
    ? { route: '#e6b566', today: '#e8804a', ok: '#8fcf7e', pin: '#e6b566', stay: '#f3e7cd', onPin: '#241a0e', halo: '#1f1810', ink: '#f3e7cd', quiet: '#bcab8a', flight: '#8fc4d6', land: '#352a1c' }
    : { route: '#2f5d3a', today: '#b5451b', ok: '#2b7a45', pin: '#2f5d3a', stay: '#23301f', onPin: '#fbf5e6', halo: '#fbf5e6', ink: '#23301f', quiet: '#5d6650', flight: '#2a6188', land: '#efe6d2' }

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
