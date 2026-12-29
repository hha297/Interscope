import type { Map as MapLibreMap } from 'maplibre-gl';

export const LAYER_CORRIDOR_LANES_ID = 'interscope-corridor-lanes';

export interface StyleLayerLike {
  id: string;
  type: string;
  source?: string;
  'source-layer'?: string;
}

export type CorridorPaintCategory =
  | 'asphalt_major'
  | 'asphalt_minor'
  | 'asphalt_service'
  | 'casing'
  | 'sidewalk'
  | 'rail_2d'
  | 'ground'
  | 'building_fill'
  | 'street_label';

/**
 * Identify non-transit symbol layers that clutter street-level Follow/POV views
 * while preserving transit stop POIs, street names, and all `interscope-*` layers.
 */
export function isNonTransitPoiLayer(layer: StyleLayerLike): boolean {
  if (layer.type !== 'symbol') return false;
  if (layer.id.startsWith('interscope-')) return false;

  const id = layer.id;
  const sourceLayer = layer['source-layer'] ?? '';

  if (/highway[-_]shield|road_shield/i.test(id)) return true;

  // Keep transit stops/stations and street names readable at street level
  if (
    /poi_transit|transit|station|stop|highway[-_]name|road[-_]name|street[-_]name/i.test(id) ||
    sourceLayer === 'transportation_name'
  ) {
    return false;
  }

  if (sourceLayer === 'poi') return true;
  if (/^road_one_?way_?arrow|^road_oneway/i.test(id)) return true;
  if (/^airport$|^waterway_line_label$|^water_name|^label_|^place_/i.test(id)) {
    return true;
  }

  return false;
}

/**
 * Classify OpenFreeMap `liberty` and `dark` layers for cohesive street-corridor
 * asphalt/sidewalk/building recoloring during Follow/POV.
 */
export function classifyCorridorPaintLayer(layer: StyleLayerLike): CorridorPaintCategory | null {
  const id = layer.id;
  if (
    id.startsWith('interscope-') ||
    id.startsWith('satellite-') ||
    id.startsWith('ortho-')
  ) {
    return null;
  }

  if (layer.type === 'symbol') {
    if (/^highway[-_]name/i.test(id)) return 'street_label';
    return null;
  }

  if (id === 'building' && layer.type === 'fill') return 'building_fill';

  if (layer.type === 'background') return 'ground';
  if (
    layer.type === 'fill' &&
    (id === 'landuse_residential' ||
      /^landuse_/.test(id) ||
      id === 'road_area_pier')
  ) {
    return 'ground';
  }

  if (layer.type !== 'line') return null;

  if (/rail/i.test(id)) return 'rail_2d';
  if (/path_pedestrian|highway_path/i.test(id)) return 'sidewalk';
  if (/casing/i.test(id)) return 'casing';
  if (/service_track|road_pier/i.test(id)) return 'asphalt_service';
  if (/motorway|trunk_primary|secondary_tertiary|highway_major|highway_motorway|road_link|bridge_link/i.test(id)) {
    return 'asphalt_major';
  }
  if (/road_minor|bridge_street|highway_minor/i.test(id)) return 'asphalt_minor';

  return null;
}

function getPaletteOverrides(
  category: CorridorPaintCategory,
  darkMode: boolean,
): Record<string, unknown> {
  switch (category) {
    case 'asphalt_major':
      return { 'line-color': darkMode ? '#1D222B' : '#2E333A' };
    case 'asphalt_minor':
      return { 'line-color': darkMode ? '#232933' : '#343940' };
    case 'asphalt_service':
      return { 'line-color': darkMode ? '#2A303B' : '#3F454E' };
    case 'casing':
      return { 'line-color': darkMode ? '#3A4352' : '#59616B' };
    case 'sidewalk':
      return { 'line-color': darkMode ? '#323945' : '#9FA6AF' };
    case 'rail_2d':
      return { 'line-color': darkMode ? '#475262' : '#616B76' };
    case 'ground':
      return category === 'ground' ? { 'background-color': darkMode ? '#151A24' : '#C1C7CE', 'fill-color': darkMode ? '#151A24' : '#C1C7CE' } : {};
    case 'building_fill':
      return {
        'fill-color': darkMode ? '#1E2532' : '#C7C1B7',
        'fill-outline-color': darkMode ? '#2C3648' : '#ADA79E',
      };
    case 'street_label':
      return {
        'text-color': '#F4F6F8',
        'text-halo-color': '#1E232A',
        'text-halo-width': 1.6,
      };
  }
}

function getPropsForLayer(
  category: CorridorPaintCategory,
  layerType: string,
  darkMode: boolean,
): Record<string, unknown> {
  if (category === 'ground') {
    const color = darkMode ? '#151A24' : '#C1C7CE';
    return layerType === 'background' ? { 'background-color': color } : { 'fill-color': color };
  }
  return getPaletteOverrides(category, darkMode);
}

/**
 * Owns street-level symbol decluttering (non-transit POIs) and asphalt/corridor
 * paint overrides during Follow/POV, cleanly restoring 100% of original state on exit.
 */
export class StreetCorridorStyler {
  private savedSymbolVisibility = new Map<string, 'visible' | 'none'>();
  private savedPaintProps = new Map<string, Record<string, unknown>>();
  private declutterActive = false;
  private asphaltActive = false;
  private asphaltDark = false;

  resetForNewStyle(): void {
    this.savedSymbolVisibility.clear();
    this.savedPaintProps.clear();
    this.declutterActive = false;
    this.asphaltActive = false;
  }

  setDeclutter(map: MapLibreMap | null, active: boolean, styleReady = true): void {
    if (!map || !styleReady) return;

    if (active) {
      const layers = (map.getStyle()?.layers ?? []) as StyleLayerLike[];
      for (const layer of layers) {
        if (!isNonTransitPoiLayer(layer)) continue;
        if (!this.savedSymbolVisibility.has(layer.id)) {
          const cur = map.getLayoutProperty(layer.id, 'visibility');
          this.savedSymbolVisibility.set(layer.id, cur === 'none' ? 'none' : 'visible');
        }
        map.setLayoutProperty(layer.id, 'visibility', 'none');
      }
      this.declutterActive = true;
      return;
    }

    if (!this.declutterActive && this.savedSymbolVisibility.size === 0) return;
    for (const [layerId, vis] of this.savedSymbolVisibility.entries()) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', vis);
      }
    }
    this.savedSymbolVisibility.clear();
    this.declutterActive = false;
  }

  setAsphaltPalette(map: MapLibreMap | null, active: boolean, darkMode: boolean, styleReady = true): void {
    if (!map || !styleReady) return;

    if (!active) {
      if (this.asphaltActive || this.savedPaintProps.size > 0) {
        for (const [layerId, props] of this.savedPaintProps.entries()) {
          if (!map.getLayer(layerId)) continue;
          for (const [prop, originalVal] of Object.entries(props)) {
            try {
              map.setPaintProperty(layerId, prop, originalVal as never);
            } catch {
              // Ignore paint restore error if style is mid-transition
            }
          }
        }
        this.savedPaintProps.clear();
      }
      if (map.getLayer(LAYER_CORRIDOR_LANES_ID)) {
        map.setLayoutProperty(LAYER_CORRIDOR_LANES_ID, 'visibility', 'none');
      }
      this.asphaltActive = false;
      return;
    }

    if (this.asphaltActive && this.asphaltDark === darkMode) {
      if (map.getLayer(LAYER_CORRIDOR_LANES_ID)) {
        map.setLayoutProperty(LAYER_CORRIDOR_LANES_ID, 'visibility', 'visible');
      }
      return;
    }

    const layers = (map.getStyle()?.layers ?? []) as StyleLayerLike[];
    let transportationSource: string | null = null;
    let firstBuilding3dOrInterscopeId: string | undefined;

    for (const layer of layers) {
      if (!transportationSource && layer['source-layer'] === 'transportation' && layer.source) {
        transportationSource = layer.source;
      }
      if (
        !firstBuilding3dOrInterscopeId &&
        (layer.id === 'building-3d' || layer.id.startsWith('interscope-'))
      ) {
        firstBuilding3dOrInterscopeId = layer.id;
      }

      const category = classifyCorridorPaintLayer(layer);
      if (!category) continue;

      const overrides = getPropsForLayer(category, layer.type, darkMode);
      let saved = this.savedPaintProps.get(layer.id);
      if (!saved) {
        saved = {};
        this.savedPaintProps.set(layer.id, saved);
      }

      for (const [prop, value] of Object.entries(overrides)) {
        if (!(prop in saved)) {
          const orig = map.getPaintProperty(layer.id, prop);
          if (orig !== undefined) {
            saved[prop] = structuredCloneSafe(orig);
          }
        }
        try {
          map.setPaintProperty(layer.id, prop, value as never);
        } catch {
          // Ignore unsupported property on a specific custom style
        }
      }
    }

    if (transportationSource) {
      const laneColor = darkMode ? 'rgba(226, 232, 240, 0.34)' : 'rgba(241, 245, 249, 0.48)';
      if (!map.getLayer(LAYER_CORRIDOR_LANES_ID)) {
        try {
          map.addLayer(
            {
              id: LAYER_CORRIDOR_LANES_ID,
              type: 'line',
              source: transportationSource,
              'source-layer': 'transportation',
              minzoom: 14.5,
              filter: [
                'all',
                ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
                ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk', 'minor'], true, false],
              ],
              layout: {
                visibility: 'visible',
                'line-cap': 'butt',
                'line-join': 'round',
              },
              paint: {
                'line-color': laneColor,
                'line-dasharray': [3, 4.5],
                'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 0.6, 17.5, 1.3, 20, 2.1],
              },
            },
            firstBuilding3dOrInterscopeId,
          );
        } catch {
          // Ignore if source-layer is missing in custom style
        }
      } else {
        map.setLayoutProperty(LAYER_CORRIDOR_LANES_ID, 'visibility', 'visible');
        map.setPaintProperty(LAYER_CORRIDOR_LANES_ID, 'line-color', laneColor);
      }
    }

    this.asphaltActive = true;
    this.asphaltDark = darkMode;
  }
}

function structuredCloneSafe<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  try {
    return JSON.parse(JSON.stringify(val)) as T;
  } catch {
    return val;
  }
}
