import type { StyleSpecification } from 'maplibre-gl';

export type MapStyleId = 'street' | 'dark' | 'satellite';

export interface MapStyleOption {
  id: MapStyleId;
  label: string;
  description: string;
  /** Whether floating UI chrome should adopt dark contrast mode on this background. */
  isDarkChrome: boolean;
  attribution: string;
  requiresKey: boolean;
}

export const MAP_STYLE_OPTIONS: MapStyleOption[] = [
  {
    id: 'street',
    label: 'Street',
    description: 'Detailed roads, labels, and buildings',
    isDarkChrome: false,
    attribution: 'OpenFreeMap · © OpenStreetMap contributors',
    requiresKey: false,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'High-contrast night map',
    isDarkChrome: true,
    attribution: 'OpenFreeMap · © OpenStreetMap contributors',
    requiresKey: false,
  },
  {
    id: 'satellite',
    label: 'Satellite',
    description: 'Real-world aerial imagery',
    isDarkChrome: true,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    requiresKey: false,
  },
];

export const DEFAULT_STREET_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

/**
 * Default keyless satellite raster tile template (fallback when no custom URL is configured).
 * Override via SATELLITE_TILE_URL / NEXT_PUBLIC_SATELLITE_TILE_URL / EXPO_PUBLIC_SATELLITE_TILE_URL.
 */
export const DEFAULT_SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const DEFAULT_SATELLITE_ATTRIBUTION = 'Imagery © Esri, Maxar, Earthstar Geographics';

export const SATELLITE_SOURCE_ID = 'satellite-tiles';
export const SATELLITE_LAYER_ID = 'satellite-layer';

/**
 * Tuned raster paint defaults so colorful 3D vehicles and route overlays stand out
 * clearly against archived satellite imagery without washing out details.
 */
export const SATELLITE_PAINT_DEFAULTS = {
  'raster-brightness-max': 0.85,
  'raster-saturation': -0.15,
  'raster-fade-duration': 300,
} as const;

/**
 * Declarative configuration for a regional open-data ultra-HD orthophoto overlay.
 * MapLibre fetches tiles ONLY within `bounds` and `minzoom..maxzoom`, letting global
 * satellite imagery fill every region outside without extra requests or code changes.
 */
export interface OrthophotoOverlayConfig {
  id: string;
  name: string;
  country: string;
  tiles: string[];
  tileSize: number;
  /** [west, south, east, north] in WGS84 degrees. */
  bounds: [number, number, number, number];
  minzoom: number;
  maxzoom: number;
  attribution: string;
  license: string;
}

/**
 * Global-first registry of verified keyless open-data aerial orthophoto overlays.
 * Add new cities/countries (e.g. Lantmäteriet SE, Kartverket NO, PDOK NL, NRW DE)
 * by appending a declarative entry here — no engine or UI changes required.
 */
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
  id: MapStyleId,
  customStreetUrl?: string,
  customDarkUrl?: string,
  satelliteTileUrl?: string,
): string | StyleSpecification {
  switch (id) {
    case 'dark':
      return customDarkUrl ?? DEFAULT_DARK_STYLE_URL;
    case 'satellite':
      return buildSatelliteStyleSpec(satelliteTileUrl);
    case 'street':
    default:
      return customStreetUrl ?? DEFAULT_STREET_STYLE_URL;
  }
}

export function isDarkChromeStyle(id: MapStyleId): boolean {
  return id === 'dark' || id === 'satellite';
}
