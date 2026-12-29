import type { StyleSpecification } from 'maplibre-gl';

/**
 * 6 mutually exclusive basemap modes across OpenFreeMap, Mapbox, and Google:
 * - `'open-bright'`       -> OpenFreeMap lightweight bright vector street map
 * - `'open-dark'`         -> OpenFreeMap lightweight dark vector street map
 * - `'mapbox-3d'`         -> Mapbox high-polish 3D vector base (streets-v12 + 3D buildings)
 * - `'mapbox-globe'`      -> Mapbox planetary 3D globe view (dark-v11 + globe projection + starfield)
 * - `'mapbox-2d-overlay'` -> Mapbox crisp minimalist 2D data overlay map (light-v11, flat 2D)
 * - `'google-satellite'`  -> Google Photorealistic 3D Tiles exclusive satellite mode (all zooms)
 */
export type MapStyleId =
  | 'mapbox-3d'
  | 'mapbox-2d-overlay'
  | 'google-satellite'
  | 'open-bright'
  | 'open-dark'
  | 'osm-standard';

export const DEFAULT_MAP_STYLE_ID: MapStyleId = 'mapbox-3d';

export type LegacyMapStyleId =
  | 'street'
  | 'light'
  | 'dark'
  | 'satellite'
  | 'mapbox-globe'
  | 'mapbox-markers'
  | 'google-default';
export type MapStyleInput = MapStyleId | LegacyMapStyleId;
export type BasemapProvider = 'mapbox' | 'google-3d-tiles' | 'openfreemap' | 'osm';
export type MapboxLightPreset = 'night' | 'dawn' | 'day' | 'dusk';
export type MapboxStandardTheme = 'default' | 'faded' | 'monochrome';

export const MAPBOX_STANDARD_STYLE_URL = 'mapbox://styles/mapbox/standard';

/**
 * Pure time-of-day resolver for native Mapbox Standard `lightPreset` (automatic, hidden from UI):
 * - 21:00 – 02:59 -> 'night'
 * - 03:00 – 08:59 -> 'dawn'
 * - 09:00 – 14:59 -> 'day'
 * - 15:00 – 20:59 -> 'dusk'
 */
export function resolveLightPresetFromTime(date: Date = new Date()): MapboxLightPreset {
  const hour = date.getHours();
  if (hour >= 21 || hour < 3) return 'night';
  if (hour >= 3 && hour < 9) return 'dawn';
  if (hour >= 9 && hour < 15) return 'day';
  return 'dusk';
}

export function usesNativeMapboxEngine(styleId: MapStyleInput): boolean {
  return resolveBasemapProvider(styleId) === 'mapbox';
}

export function normalizeMapStyleId(input: MapStyleInput): MapStyleId {
  switch (input) {
    case 'street':
    case 'light':
      return 'open-bright';
    case 'dark':
      return 'open-dark';
    case 'satellite':
      return 'google-satellite';
    case 'mapbox-globe':
    case 'mapbox-markers':
    case 'google-default':
      return 'osm-standard';
    default:
      return input;
  }
}

export function resolveBasemapProvider(styleId: MapStyleInput): BasemapProvider {
  const norm = normalizeMapStyleId(styleId);
  if (norm === 'google-satellite') return 'google-3d-tiles';
  if (norm === 'osm-standard') return 'osm';
  if (norm === 'mapbox-3d' || norm === 'mapbox-2d-overlay') {
    return 'mapbox';
  }
  return 'openfreemap';
}

/**
 * Small vertical elevation offset (meters) applied over Google Photorealistic 3D Tiles
 * so vehicles stay seated cleanly above photorealistic road/bridge/rail meshes.
 */
export const MODE_ELEVATION_OFFSET_METERS: Record<string, number> = {
  bus: 0.35,
  tram: 0.3,
  metro: 0.4,
  train: 0.45,
  ferry: 0.55,
};

export interface MapStyleOption {
  id: MapStyleId;
  provider: BasemapProvider;
  providerLabel: string;
  label: string;
  description: string;
  /** Whether floating UI chrome should adopt dark contrast mode on this background. */
  isDarkChrome: boolean;
  attribution: string;
  requiresKey: boolean;
}

export const OPENFREEMAP_ATTRIBUTION = 'OpenFreeMap · © OpenStreetMap contributors';
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
export const MAPBOX_VECTOR_ATTRIBUTION = '© Mapbox · © OpenStreetMap contributors';
export const GOOGLE_ROADMAP_ATTRIBUTION = '© Google · Map Tiles API Roadmap';
export const GOOGLE_SATELLITE_ATTRIBUTION = '© Google · Photorealistic 3D Tiles';

export const MAP_STYLE_OPTIONS: MapStyleOption[] = [
  {
    id: 'mapbox-3d',
    provider: 'mapbox',
    providerLabel: 'Mapbox',
    label: '3D Base',
    description: 'Native Mapbox Standard 3D buildings & smooth depth',
    isDarkChrome: false,
    attribution: MAPBOX_VECTOR_ATTRIBUTION,
    requiresKey: true,
  },
  {
    id: 'mapbox-2d-overlay',
    provider: 'mapbox',
    providerLabel: 'Mapbox',
    label: '2D Overlay',
    description: 'Crisp flat 2D map with live transit heatmap',
    isDarkChrome: false,
    attribution: MAPBOX_VECTOR_ATTRIBUTION,
    requiresKey: true,
  },
  {
    id: 'google-satellite',
    provider: 'google-3d-tiles',
    providerLabel: 'Google',
    label: 'Satellite',
    description: 'Exclusive Google Photorealistic 3D Tiles imagery',
    isDarkChrome: true,
    attribution: GOOGLE_SATELLITE_ATTRIBUTION,
    requiresKey: true,
  },
  {
    id: 'open-bright',
    provider: 'openfreemap',
    providerLabel: 'OpenFreeMap',
    label: 'Bright',
    description: 'Lightweight free bright vector street map',
    isDarkChrome: false,
    attribution: OPENFREEMAP_ATTRIBUTION,
    requiresKey: false,
  },
  {
    id: 'open-dark',
    provider: 'openfreemap',
    providerLabel: 'OpenFreeMap',
    label: 'Dark',
    description: 'Lightweight free dark vector street map',
    isDarkChrome: true,
    attribution: OPENFREEMAP_ATTRIBUTION,
    requiresKey: false,
  },
  {
    id: 'osm-standard',
    provider: 'osm',
    providerLabel: 'OpenStreetMap',
    label: 'OSM',
    description: 'Standard OpenStreetMap 2D raster tiles (keyless)',
    isDarkChrome: false,
    attribution: OSM_ATTRIBUTION,
    requiresKey: false,
  },
];

export const OSM_STANDARD_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function buildOsmStandardStyleSpec(tileUrl = OSM_STANDARD_TILE_URL): StyleSpecification {
  return {
    version: 8,
    sources: {
      'osm-standard-tiles': {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: 19,
        attribution: OSM_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: 'osm-standard-layer',
        type: 'raster',
        source: 'osm-standard-tiles',
      },
    ],
  };
}

export function getMapStyleOption(id: MapStyleInput): MapStyleOption {
  const norm = normalizeMapStyleId(id);
  return MAP_STYLE_OPTIONS.find((o) => o.id === norm) ?? MAP_STYLE_OPTIONS[0]!;
}

export const DEFAULT_STREET_STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';
export const DEFAULT_LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

export const MAPBOX_STYLE_URLS: Record<'mapbox-3d' | 'mapbox-2d-overlay', string> = {
  'mapbox-3d': MAPBOX_STANDARD_STYLE_URL,
  'mapbox-2d-overlay': MAPBOX_STANDARD_STYLE_URL,
};

let cachedGoogleRoadmapSession: { keySuffix: string; session: string; expiryMs: number } | null = null;

/**
 * Creates/caches a Google Map Tiles API 2D Roadmap session token (reuses `NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY`).
 * Returns a raster tile URL template suitable for MapLibre GL JS.
 */
export async function fetchGoogleRoadmapTileUrl(apiKey: string): Promise<string> {
  const key = apiKey.trim();
  const suffix = key.slice(-8);
  const now = Date.now();
  if (
    cachedGoogleRoadmapSession &&
    cachedGoogleRoadmapSession.keySuffix === suffix &&
    cachedGoogleRoadmapSession.expiryMs > now + 60_000
  ) {
    return `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(cachedGoogleRoadmapSession.session)}&key=${encodeURIComponent(key)}`;
  }

  const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mapType: 'roadmap',
      language: 'en-US',
      region: 'FI',
    }),
  });
  if (!res.ok) {
    throw new Error(`Google 2D Roadmap HTTP ${res.status}`);
  }
  const data = (await res.json()) as { session?: string; expiry?: string };
  if (!data.session) {
    throw new Error('Google Map Tiles API returned no session token');
  }
  const expiryMs = data.expiry ? Number(data.expiry) * 1000 : now + 3_600_000;
  cachedGoogleRoadmapSession = { keySuffix: suffix, session: data.session, expiryMs };
  return `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(data.session)}&key=${encodeURIComponent(key)}`;
}

export function buildGoogleRoadmapStyleSpec(tileUrl: string): StyleSpecification {
  return {
    version: 8,
    sources: {
      'google-roadmap-tiles': {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: 22,
        attribution: GOOGLE_ROADMAP_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: 'google-roadmap-layer',
        type: 'raster',
        source: 'google-roadmap-tiles',
      },
    ],
  };
}

/**
 * Transforms `mapbox://` protocol URLs returned inside Mapbox Style JSON into
 * standard HTTPS requests compatible with MapLibre GL JS v5.
 */
export function transformMapboxUrl(url: string, accessToken?: string): string {
  const token = accessToken?.trim();
  if (!token || !url.startsWith('mapbox://')) return url;

  const withoutProto = url.slice('mapbox://'.length);
  if (withoutProto.startsWith('styles/')) {
    const rest = withoutProto.slice('styles/'.length);
    const sep = rest.includes('?') ? '&' : '?';
    return `https://api.mapbox.com/styles/v1/${rest}${sep}access_token=${encodeURIComponent(token)}`;
  }
  if (withoutProto.startsWith('sprites/')) {
    const rest = withoutProto.slice('sprites/'.length);
    // Format A: sprites/{owner}/{styleId}/{draftOrVersion}(@2x).(json|png)
    const withDraft = rest.match(/^([^/]+\/[^/]+)\/[^.@]+((?:@2x)?\.(?:json|png))$/);
    if (withDraft) {
      return `https://api.mapbox.com/styles/v1/${withDraft[1]}/sprite${withDraft[2]}?access_token=${encodeURIComponent(token)}`;
    }
    // Format B: sprites/{owner}/{styleId}(@2x).(json|png)
    const noDraft = rest.match(/^([^/]+\/[^/@.]+)((?:@2x)?\.(?:json|png))$/);
    if (noDraft) {
      return `https://api.mapbox.com/styles/v1/${noDraft[1]}/sprite${noDraft[2]}?access_token=${encodeURIComponent(token)}`;
    }
    return `https://api.mapbox.com/styles/v1/${rest}?access_token=${encodeURIComponent(token)}`;
  }
  if (withoutProto.startsWith('fonts/')) {
    const rest = withoutProto.slice('fonts/'.length);
    return `https://api.mapbox.com/fonts/v1/${rest}?access_token=${encodeURIComponent(token)}`;
  }
  // Vector/raster tileset source URL (e.g. mapbox://mapbox.mapbox-streets-v8)
  const sep = withoutProto.includes('?') ? '&' : '?';
  return `https://api.mapbox.com/v4/${withoutProto}.json${sep}secure&access_token=${encodeURIComponent(token)}`;
}

const MAPBOX_ONLY_TOP_LEVEL_KEYS = [
  'projection',
  'fog',
  'imports',
  'lights',
  'schema',
  'color-theme',
  'camera',
] as const;

const MAPBOX_ONLY_PAINT_PREFIXES = [
  'fill-extrusion-ambient-occlusion',
  'fill-extrusion-flood-light',
  'fill-extrusion-rounded-roof',
  'fill-extrusion-cutoff-fade-range',
  'fill-z-offset',
  'line-z-offset',
  'line-trim-',
  'line-depth-occlusion-factor',
  'line-emissive-strength',
  'fill-emissive-strength',
  'icon-emissive-strength',
  'text-emissive-strength',
  'circle-emissive-strength',
  'background-emissive-strength',
  'sky-',
] as const;

const MAPBOX_ONLY_LAYOUT_KEYS = new Set([
  'symbol-z-elevate',
  'line-elevation-reference',
  'fill-elevation-reference',
]);

/**
 * Strips Mapbox GL JS v2/v3-only properties (such as `projection: { name: "mercator" }`,
 * `fog`, `imports`, `lights`, `slot`, and `*-emissive-strength`) so official Mapbox
 * vector styles (`streets-v12`, `dark-v11`, `light-v11`) validate and render cleanly
 * inside MapLibre GL JS v5 with zero `unknown property` errors.
 */
export function sanitizeMapboxStyleForMapLibre(
  rawStyle: Record<string, unknown>,
  accessToken?: string,
): StyleSpecification {
  const style: Record<string, unknown> = { ...rawStyle };

  for (const key of MAPBOX_ONLY_TOP_LEVEL_KEYS) {
    delete style[key];
  }

  // Keep `sprite` and `glyphs` as `mapbox://` so MapLibre appends `@2x.json`/`.png` and
  // substitutes `{fontstack}/{range}` BEFORE `transformRequest` adds `?access_token=...`.
  if (style.sources && typeof style.sources === 'object') {
    const cleanSources: Record<string, unknown> = {};
    for (const [srcId, srcVal] of Object.entries(style.sources as Record<string, unknown>)) {
      if (srcVal && typeof srcVal === 'object') {
        const srcCopy = { ...(srcVal as Record<string, unknown>) };
        if (typeof srcCopy.url === 'string') {
          srcCopy.url = transformMapboxUrl(srcCopy.url, accessToken);
        }
        cleanSources[srcId] = srcCopy;
      } else {
        cleanSources[srcId] = srcVal;
      }
    }
    style.sources = cleanSources;
  }

  if (Array.isArray(style.layers)) {
    style.layers = style.layers
      .filter((layer) => layer && typeof layer === 'object' && (layer as Record<string, unknown>).type !== 'sky')
      .map((rawLayer) => {
        const layer = { ...(rawLayer as Record<string, unknown>) };
        delete layer.slot;

        if (layer.paint && typeof layer.paint === 'object') {
          const cleanPaint: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(layer.paint as Record<string, unknown>)) {
            if (MAPBOX_ONLY_PAINT_PREFIXES.some((p) => k.startsWith(p))) continue;
            cleanPaint[k] = v;
          }
          layer.paint = cleanPaint;
        }

        if (layer.layout && typeof layer.layout === 'object') {
          const cleanLayout: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(layer.layout as Record<string, unknown>)) {
            if (MAPBOX_ONLY_LAYOUT_KEYS.has(k)) continue;
            cleanLayout[k] = v;
          }
          layer.layout = cleanLayout;
        }

        return layer;
      });
  }

  return style as unknown as StyleSpecification;
}

const mapboxStyleCache = new Map<string, StyleSpecification>();

/**
 * Fetches and sanitizes an official Mapbox GL style JSON (`streets-v12`, `dark-v11`, `light-v11`)
 * for MapLibre GL JS v5, caching the sanitized style per mode+token.
 */
export async function fetchSanitizedMapboxStyle(
  mode: 'mapbox-3d' | 'mapbox-2d-overlay',
  accessToken: string,
): Promise<StyleSpecification> {
  const token = accessToken.trim();
  const cacheKey = `${mode}:${token.slice(-8)}`;
  const cached = mapboxStyleCache.get(cacheKey);
  if (cached) return cached;

  const url = `${MAPBOX_STYLE_URLS[mode]}?access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Mapbox style HTTP ${res.status} (${mode})`);
  }
  const raw = (await res.json()) as Record<string, unknown>;
  const sanitized = sanitizeMapboxStyleForMapLibre(raw, token);
  mapboxStyleCache.set(cacheKey, sanitized);
  return sanitized;
}

/**
 * Blank non-mixing style used when a keyed provider (Mapbox) is requested without a token
 * so no other provider is ever silently blended underneath.
 */
export function buildEmptyBackdropStyleSpec(bgColor: string): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': bgColor },
      },
    ],
  };
}

/**
 * Default keyless satellite raster tile template (fallback utility; disabled in strict Google 3D mode).
 */
export const DEFAULT_SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const DEFAULT_SATELLITE_ATTRIBUTION = 'Imagery © Esri, Maxar, Earthstar Geographics';

export const SATELLITE_SOURCE_ID = 'satellite-tiles';
export const SATELLITE_LAYER_ID = 'satellite-layer';

export const SATELLITE_PAINT_DEFAULTS = {
  'raster-brightness-max': 0.85,
  'raster-saturation': -0.15,
  'raster-fade-duration': 300,
} as const;

export interface OrthophotoOverlayConfig {
  id: string;
  name: string;
  country: string;
  tiles: string[];
  tileSize: number;
  bounds: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  attribution: string;
  license: string;
}

export const DEFAULT_ORTHOPHOTO_OVERLAYS: OrthophotoOverlayConfig[] = [
  {
    id: 'ortho-fi-helsinki-5cm',
    name: 'Helsinki Orthophoto (5 cm/px)',
    country: 'FI',
    tiles: [
      'https://kartta.hel.fi/ws/geoserver/avoindata/gwc/service/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=Ortoilmakuva&STYLE=&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}',
    ],
    tileSize: 256,
    bounds: [24.83, 60.14, 25.19, 60.27],
    minzoom: 14,
    maxzoom: 20,
    attribution: 'City of Helsinki, City Survey Services',
    license: 'CC BY 4.0',
  },
];

export function orthophotoLayerId(overlayId: string): string {
  return `${overlayId}-layer`;
}

export const MAPBOX_SATELLITE_ATTRIBUTION = '© Mapbox © Maxar © OpenStreetMap';

export function buildMapboxSatelliteTileUrl(accessToken: string): string {
  return `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=${encodeURIComponent(accessToken.trim())}`;
}

export function resolveSatelliteSourceConfig(
  customTileUrl?: string,
  mapboxAccessToken?: string,
): { url: string; attribution: string } {
  const trimmedUrl = customTileUrl?.trim();
  if (trimmedUrl && trimmedUrl.length > 0) {
    const isMapbox = trimmedUrl.includes('api.mapbox.com');
    return {
      url: trimmedUrl,
      attribution: isMapbox ? MAPBOX_SATELLITE_ATTRIBUTION : DEFAULT_SATELLITE_ATTRIBUTION,
    };
  }
  const trimmedToken = mapboxAccessToken?.trim();
  if (trimmedToken && trimmedToken.startsWith('pk.')) {
    return {
      url: buildMapboxSatelliteTileUrl(trimmedToken),
      attribution: MAPBOX_SATELLITE_ATTRIBUTION,
    };
  }
  return {
    url: DEFAULT_SATELLITE_TILE_URL,
    attribution: DEFAULT_SATELLITE_ATTRIBUTION,
  };
}

export function resolveSatelliteTileUrl(
  customUrl?: string,
  mapboxAccessToken?: string,
): string {
  return resolveSatelliteSourceConfig(customUrl, mapboxAccessToken).url;
}

export function buildSatelliteStyleSpec(satelliteTileUrl?: string): StyleSpecification {
  return {
    version: 8,
    sources: {
      [SATELLITE_SOURCE_ID]: {
        type: 'raster',
        tiles: [resolveSatelliteTileUrl(satelliteTileUrl)],
        tileSize: 256,
        maxzoom: 19,
        attribution: DEFAULT_SATELLITE_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: SATELLITE_LAYER_ID,
        type: 'raster',
        source: SATELLITE_SOURCE_ID,
        paint: { ...SATELLITE_PAINT_DEFAULTS },
      },
    ],
  };
}

export function resolveMapStyle(
  id: MapStyleInput,
  customStreetUrl?: string,
  customDarkUrl?: string,
  satelliteTileUrl?: string,
  mapboxAccessToken?: string,
): string | StyleSpecification {
  const norm = normalizeMapStyleId(id);
  const token = mapboxAccessToken?.trim();
  switch (norm) {
    case 'open-dark':
      return customDarkUrl ?? DEFAULT_DARK_STYLE_URL;
    case 'mapbox-3d':
      return token
        ? `${MAPBOX_STYLE_URLS['mapbox-3d']}?access_token=${encodeURIComponent(token)}`
        : buildEmptyBackdropStyleSpec('#f3f0ea');
    case 'mapbox-2d-overlay':
      return token
        ? `${MAPBOX_STYLE_URLS['mapbox-2d-overlay']}?access_token=${encodeURIComponent(token)}`
        : buildEmptyBackdropStyleSpec('#f6f6f4');
    case 'osm-standard':
      return buildOsmStandardStyleSpec();
    case 'google-satellite':
      return buildSatelliteStyleSpec(satelliteTileUrl);
    case 'open-bright':
    default:
      return customStreetUrl ?? DEFAULT_STREET_STYLE_URL;
  }
}

export function isDarkChromeStyle(id: MapStyleInput): boolean {
  const norm = normalizeMapStyleId(id);
  return norm === 'open-dark' || norm === 'google-satellite';
}
