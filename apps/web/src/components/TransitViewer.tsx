'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { SUPPORTED_LANGUAGES, type SupportedLang } from '@/i18n/config';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'mapbox-gl/dist/mapbox-gl.css';
import {
  BRIDGE_CONTRACT_VERSION,
  parseRNToWebMessage,
  serializeBridgeMessage,
  type WebToRNMessage,
} from '@interscope/bridge-contract';
import {
  classifyVehicleOperationalState,
  haversineDistanceMeters,
  type BBox,
  type RegionInfo,
  type RegionRuntimeStatus,
  type RouteStop,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleRouteDetail,
} from '@interscope/shared-types';
import {
  MAP_STYLE_OPTIONS,
  Transit3DEngine,
  formatVehicleMarkerLabel,
  getMapStyleOption,
  normalizeMapStyleId,
  resolveLivery,
  type CameraMode,
  type City3DTilesStatus,
  type City3DTilesetEntry,
  type JourneyOverlayLeg,
  type MapStyleId,
  type MapboxStandardTheme,
  type VehicleCountsByMode,
  type VehicleRenderMode,
} from '@interscope/transit-3d';
import { CityPickerModal, type SelectedLocation } from './CityPickerModal';
import { CountryFlag } from './CountryFlag';
import { JourneyPlannerDrawer } from './JourneyPlannerDrawer';
import { StationInspectorSheet, type ClickedStop } from './StationInspectorSheet';
import { translateCityName } from '@/lib/catalogI18n';
import { buildCityPath } from '@/lib/locations';
import { getRuntimeApiBase, getRuntimeWsUrl } from '@/lib/runtimeUrls';
import { useSiteTheme } from '@/lib/siteTheme';
import { getOperatorTicketUrl } from '@/lib/tickets';
import {
  CloseIcon,
  CompassIcon,
  InfoIcon,
  LayersIcon,
  MinusIcon,
  ModeIcon,
  MoonIcon,
  PlusIcon,
  RecenterIcon,
  SearchIcon,
  SunIcon,
} from './TransitIcons';

interface TransitViewerProps {
  region?: string;
  initialModes?: TransportMode[];
  routeBanner?: string;
  initialLocation?: StoredLocation;
  /** When true (native mobile WebView), render ONLY the 3D map canvas with zero web UI overlays. */
  embedMode?: boolean;
}

const ALL_MODES: TransportMode[] = ['bus', 'tram', 'metro', 'train', 'ferry'];

const MODE_META: Record<TransportMode, { label: string; color: string }> = {
  bus: { label: 'Bus', color: '#007AC9' },
  tram: { label: 'Tram', color: '#008151' },
  metro: { label: 'Metro', color: '#CA4000' },
  train: { label: 'Train', color: '#00873E' },
  ferry: { label: 'Ferry', color: '#007A99' },
};

const MODEL_LABELS: Record<string, string> = {
  bus_standard: 'City Bus (12m)',
  bus_articulated: 'Articulated Trunk Bus (18m)',
  bus_double_decker: 'Double-Decker Bus',
  tram_module: 'Articulated Tram',
  metro_car: 'Metro Trainset',
  train_car: 'Rail Trainset',
  ferry: 'Passenger Ferry',
};

const EMPTY_COUNTS: VehicleCountsByMode = {
  total: 0,
  bus: 0,
  tram: 0,
  metro: 0,
  train: 0,
  ferry: 0,
};

function formatDelay(delaySeconds: number | null): { text: string; delayed: boolean } {
  if (delaySeconds === null) return { text: 'N/A', delayed: false };
  if (Math.abs(delaySeconds) < 30) return { text: 'On time', delayed: false };
  const sign = delaySeconds > 0 ? '+' : '−';
  const abs = Math.abs(delaySeconds);
  if (abs >= 60) {
    const mins = Math.floor(abs / 60);
    const secs = abs % 60;
    return {
      text: secs > 0 ? `${sign}${mins}m ${secs}s` : `${sign}${mins}m`,
      delayed: delaySeconds >= 180,
    };
  }
  return { text: `${sign}${abs}s`, delayed: false };
}

const AVERAGE_ROUTE_SPEED_MS: Record<TransportMode, number> = {
  bus: 7.5,
  tram: 5.5,
  metro: 12.0,
  train: 22.0,
  ferry: 5.0,
};

const ROADMAP_ROW_HEIGHT = 36;

/**
 * Project the vehicle's live coordinate onto the ordered stop sequence to obtain:
 * - continuous segment index + fraction `t` in [0, 1] (used to slide the live dot smoothly)
 * - live passed/current/upcoming stop indices
 * - total route length (km) and honest per-stop ETA estimates
 */
function computeRouteProgressAndEtas(
  route: VehicleRouteDetail,
  vehicle: UnifiedVehicle,
): {
  totalKm: number;
  etas: Map<string, string>;
  segmentIndex: number;
  segmentFraction: number;
  currentStopName: string | null;
  nextStopName: string | null;
  liveStatuses: Array<'passed' | 'current' | 'upcoming'>;
} {
  let totalMeters = 0;
  for (let i = 0; i < route.geometry.length - 1; i++) {
    const a = route.geometry[i]!;
    const b = route.geometry[i + 1]!;
    totalMeters += haversineDistanceMeters(a[1], a[0], b[1], b[0]);
  }

  const stops = route.stops;
  if (stops.length === 0) {
    return {
      totalKm: totalMeters / 1000,
      etas: new Map(),
      segmentIndex: 0,
      segmentFraction: 0,
      currentStopName: route.currentStopName,
      nextStopName: route.nextStopName,
      liveStatuses: [],
    };
  }

  // Project vehicle coordinate onto each stop-to-stop segment in local equirectangular meters
  const vLat = vehicle.position.lat;
  const vLon = vehicle.position.lon;
  const cosLat = Math.cos((vLat * Math.PI) / 180);
  let bestSegIdx = 0;
  let bestT = 0;
  let bestDistSq = Infinity;

  if (stops.length === 1) {
    bestSegIdx = 0;
    bestT = 0;
  } else {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i]!;
      const b = stops[i + 1]!;
      const ax = (a.lon - vLon) * cosLat;
      const ay = a.lat - vLat;
      const bx = (b.lon - vLon) * cosLat;
      const by = b.lat - vLat;
      const abx = bx - ax;
      const aby = by - ay;
      const abLenSq = abx * abx + aby * aby;
      const t =
        abLenSq > 1e-12
          ? Math.max(0, Math.min(1, -(ax * abx + ay * aby) / abLenSq))
          : 0;
      const px = ax + abx * t;
      const py = ay + aby * t;
      const dSq = px * px + py * py;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSegIdx = i;
        bestT = t;
      }
    }
  }

  const liveStatuses: Array<'passed' | 'current' | 'upcoming'> = stops.map((_, idx) => {
    if (idx < bestSegIdx) return 'passed';
    if (idx === bestSegIdx) return bestT > 0.85 ? 'passed' : 'current';
    if (idx === bestSegIdx + 1 && bestT > 0.85) return 'current';
    return 'upcoming';
  });

  const currentIdx = Math.max(
    0,
    liveStatuses.findIndex((st) => st === 'current'),
  );
  const currentStopName = stops[currentIdx]?.name ?? null;
  const nextStopName = stops[currentIdx + 1]?.name ?? null;

  const etas = new Map<string, string>();
  const speedMs = Math.max(
    AVERAGE_ROUTE_SPEED_MS[vehicle.mode] ?? 7.0,
    (vehicle.position.speedMs ?? 0) * 0.75,
  );

  // Compute remaining distance from vehicle's exact position to each upcoming stop
  let remainingMeters = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    const st = liveStatuses[i]!;
    if (st === 'current') {
      etas.set(stop.id, 'Now');
      continue;
    }
    if (st === 'passed') {
      if (stop.actualTime && stop.actualTime.includes('T')) {
        etas.set(
          stop.id,
          new Date(stop.actualTime).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
      }
      continue;
    }
    if (stop.scheduledTime && stop.scheduledTime.includes('T')) {
      etas.set(
        stop.id,
        new Date(stop.scheduledTime).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
      continue;
    }
    if (i === bestSegIdx + 1) {
      remainingMeters = haversineDistanceMeters(vLat, vLon, stop.lat, stop.lon);
    } else if (i > bestSegIdx + 1) {
      const prev = stops[i - 1]!;
      remainingMeters += haversineDistanceMeters(prev.lat, prev.lon, stop.lat, stop.lon);
    }
    const mins = Math.max(1, Math.round(remainingMeters / speedMs / 60));
    etas.set(stop.id, `~${mins} min`);
  }

  return {
    totalKm: totalMeters / 1000,
    etas,
    segmentIndex: bestSegIdx,
    segmentFraction: bestT,
    currentStopName,
    nextStopName,
    liveStatuses,
  };
}

function EditorialSwitch({
  checked,
  label,
  description,
  onToggle,
}: {
  checked: boolean;
  label: string;
  description: string;
  onToggle: () => void;
}) {
  return (
    <div className="switch-row">
      <div className="switch-label-group">
        <span className="switch-title">{label}</span>
        <span className="switch-desc">{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className="editorial-switch"
        onClick={onToggle}
      >
        <span className="editorial-switch-thumb" />
      </button>
    </div>
  );
}

const STORAGE_KEY = 'interscope.selectedLocation.v1';
const USER_LOC_STORAGE_KEY = 'interscope.userLocation.v1';
const LANG_STORAGE_KEY = 'interscope.language.v1';

interface SavedUserLocation {
  lat: number;
  lon: number;
  accuracy: number | null;
  ts: number;
}

function readSavedUserLocation(): SavedUserLocation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_LOC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedUserLocation>;
    if (
      typeof parsed.lat === 'number' &&
      Number.isFinite(parsed.lat) &&
      typeof parsed.lon === 'number' &&
      Number.isFinite(parsed.lon)
    ) {
      return {
        lat: parsed.lat,
        lon: parsed.lon,
        accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : null,
        ts: typeof parsed.ts === 'number' ? parsed.ts : Date.now(),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeSavedUserLocation(loc: SavedUserLocation): void {
  try {
    window.localStorage.setItem(USER_LOC_STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // Ignore storage write errors
  }
}

interface StoredLocation {
  regionId: string;
  cityId: string;
  cityName: string;
  country: string;
  countryName: string;
  lat: number;
  lon: number;
  zoom: number;
  bbox?: BBox | null;
}

function MapStylePreview({ id }: { id: MapStyleId }) {
  if (id === 'open-dark') {
    return (
      <svg viewBox="0 0 88 88" className="map-style-preview-svg" aria-hidden="true">
        <rect width="88" height="88" fill="#17191c" />
        <path d="M0 54 C18 46, 30 62, 46 58 C62 54, 72 68, 88 64 L88 88 L0 88 Z" fill="#102133" />
        <rect x="8" y="10" width="22" height="18" rx="3" fill="#202429" />
        <rect x="38" y="8" width="20" height="22" rx="3" fill="#22272c" />
        <rect x="64" y="12" width="16" height="18" rx="3" fill="#1f2328" />
        <rect x="12" y="34" width="20" height="14" rx="3" fill="#1b2621" />
        <path d="M0 32 L88 26" stroke="#3c434d" strokeWidth="3.5" fill="none" />
        <path d="M34 0 L30 88" stroke="#535c69" strokeWidth="4" fill="none" />
        <path d="M60 0 L62 66" stroke="#343a42" strokeWidth="2.5" fill="none" />
        <circle cx="32" cy="30" r="4" fill="#38bdf8" stroke="#17191c" strokeWidth="1.5" />
        <circle cx="61" cy="28" r="3.5" fill="#f37338" stroke="#17191c" strokeWidth="1.5" />
      </svg>
    );
  }
  if (id === 'mapbox-3d') {
    return (
      <svg viewBox="0 0 88 88" className="map-style-preview-svg" aria-hidden="true">
        <rect width="88" height="88" fill="#ebe7e0" />
        <path d="M0 58 C24 52, 48 64, 88 58 L88 88 L0 88 Z" fill="#9bc2eb" />
        <polygon points="10,34 26,26 42,34 26,42" fill="#d8cfc3" />
        <polygon points="10,34 26,42 26,56 10,48" fill="#bdb3a4" />
        <polygon points="26,42 42,34 42,48 26,56" fill="#cfc5b8" />
        <polygon points="44,18 62,10 78,18 60,26" fill="#e2d9cd" />
        <polygon points="44,18 60,26 60,46 44,38" fill="#b7ada0" />
        <polygon points="60,26 78,18 78,38 60,46" fill="#cbc1b3" />
        <circle cx="28" cy="60" r="4" fill="#007AC9" stroke="#ffffff" strokeWidth="1.5" />
        <circle cx="62" cy="52" r="3.5" fill="#008151" stroke="#ffffff" strokeWidth="1.4" />
      </svg>
    );
  }
  if (id === 'osm-standard') {
    return (
      <svg viewBox="0 0 88 88" className="map-style-preview-svg" aria-hidden="true">
        <rect width="88" height="88" fill="#f2efe9" />
        <path d="M0 58 C24 52, 48 64, 88 58 L88 88 L0 88 Z" fill="#aad3df" />
        <rect x="8" y="34" width="22" height="14" rx="4" fill="#cdebb0" />
        <rect x="62" y="32" width="18" height="16" rx="4" fill="#cdebb0" />
        <path d="M0 28 L88 22" stroke="#ffffff" strokeWidth="5" fill="none" />
        <path d="M0 28 L88 22" stroke="#fcd6a4" strokeWidth="2.4" fill="none" />
        <path d="M36 0 L30 88" stroke="#ffffff" strokeWidth="5.5" fill="none" />
        <path d="M36 0 L30 88" stroke="#f9b29c" strokeWidth="2.6" fill="none" />
        <circle cx="34" cy="26" r="4" fill="#7ebc6f" stroke="#ffffff" strokeWidth="1.6" />
        <circle cx="62" cy="40" r="3.6" fill="#007AC9" stroke="#ffffff" strokeWidth="1.4" />
      </svg>
    );
  }
  if (id === 'mapbox-2d-overlay') {
    return (
      <svg viewBox="0 0 88 88" className="map-style-preview-svg" aria-hidden="true">
        <rect width="88" height="88" fill="#f6f6f4" />
        <path d="M0 64 C24 58, 56 70, 88 62 L88 88 L0 88 Z" fill="#d9e7f4" />
        <path d="M0 28 L88 22" stroke="#e2e2de" strokeWidth="3.2" fill="none" />
        <path d="M30 0 L28 88" stroke="#e2e2de" strokeWidth="3.5" fill="none" />
        <path d="M10 48 C28 32, 50 42, 78 20" stroke="#007AC9" strokeWidth="3.2" strokeLinecap="round" fill="none" />
        <path d="M16 14 C36 28, 48 54, 72 62" stroke="#008151" strokeWidth="2.8" strokeLinecap="round" fill="none" />
        <circle cx="44" cy="37" r="4.2" fill="#007AC9" stroke="#ffffff" strokeWidth="1.6" />
        <circle cx="56" cy="49" r="3.8" fill="#008151" stroke="#ffffff" strokeWidth="1.5" />
      </svg>
    );
  }
  if (id === 'google-satellite') {
    return (
      <svg viewBox="0 0 88 88" className="map-style-preview-svg" aria-hidden="true">
        <defs>
          <linearGradient id="satLand" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3f5236" />
            <stop offset="50%" stopColor="#4f5f40" />
            <stop offset="100%" stopColor="#2f3f2c" />
          </linearGradient>
          <linearGradient id="satWater" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1d3b4d" />
            <stop offset="100%" stopColor="#112736" />
          </linearGradient>
        </defs>
        <rect width="88" height="88" fill="url(#satLand)" />
        <path d="M0 56 C20 48, 34 62, 52 56 C68 50, 76 64, 88 60 L88 88 L0 88 Z" fill="url(#satWater)" />
        <polygon points="6,8 28,6 26,28 4,26" fill="#6b7263" opacity="0.7" />
        <polygon points="36,10 56,12 52,32 34,30" fill="#828275" opacity="0.6" />
        <polygon points="64,6 82,8 80,28 62,26" fill="#5b6652" opacity="0.75" />
        <polygon points="10,34 30,36 28,46 8,44" fill="#2d4429" opacity="0.85" />
        <path d="M0 32 L88 26" stroke="#c7c2b6" strokeWidth="2.4" opacity="0.65" fill="none" />
        <path d="M32 0 L28 58" stroke="#d4cfc4" strokeWidth="2.6" opacity="0.7" fill="none" />
        <circle cx="30" cy="29" r="4" fill="#007AC9" stroke="#ffffff" strokeWidth="1.5" />
        <circle cx="62" cy="26" r="3.5" fill="#008151" stroke="#ffffff" strokeWidth="1.4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 88 88" className="map-style-preview-svg" aria-hidden="true">
      <rect width="88" height="88" fill="#f3f0ea" />
      <path d="M0 54 C18 46, 30 62, 46 58 C62 54, 72 68, 88 64 L88 88 L0 88 Z" fill="#a8cbf2" />
      <rect x="8" y="34" width="20" height="14" rx="4" fill="#cfe5bc" />
      <rect x="64" y="34" width="18" height="16" rx="4" fill="#d5e8c4" />
      <rect x="8" y="10" width="20" height="16" rx="3" fill="#e2ddd4" />
      <rect x="38" y="8" width="18" height="18" rx="3" fill="#e2ddd4" />
      <rect x="64" y="10" width="16" height="16" rx="3" fill="#e2ddd4" />
      <path d="M0 31 L88 25" stroke="#ffffff" strokeWidth="5" fill="none" />
      <path d="M0 31 L88 25" stroke="#f6cf78" strokeWidth="2.4" fill="none" />
      <path d="M33 0 L29 88" stroke="#ffffff" strokeWidth="5.5" fill="none" />
      <path d="M33 0 L29 88" stroke="#f4c563" strokeWidth="2.6" fill="none" />
      <path d="M60 0 L62 66" stroke="#ffffff" strokeWidth="3.2" fill="none" />
      <circle cx="31" cy="29" r="4" fill="#007AC9" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="61" cy="27" r="3.5" fill="#008151" stroke="#ffffff" strokeWidth="1.4" />
    </svg>
  );
}

export function TransitViewer({
  region = 'fi-hsl',
  initialModes = ALL_MODES,
  routeBanner,
  initialLocation,
  embedMode = false,
}: TransitViewerProps) {
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Transit3DEngine | null>(null);
  const roadmapListRef = useRef<HTMLDivElement | null>(null);
  const inspectorCardRef = useRef<HTMLElement | null>(null);
  const roadmapOpenRef = useRef(false);
  const lastScrolledVehicleRef = useRef<string | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  const badgeModeLabels = useMemo<Record<TransportMode, string>>(
    () => ({
      bus: t('badgeModes.bus'),
      tram: t('badgeModes.tram'),
      metro: t('badgeModes.metro'),
      train: t('badgeModes.train'),
      ferry: t('badgeModes.ferry'),
    }),
    [t],
  );

  useEffect(() => {
    engineRef.current?.setModeLabels(badgeModeLabels);
  }, [badgeModeLabels]);

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(LANG_STORAGE_KEY) as SupportedLang | null;
      if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
        void i18n.changeLanguage(savedLang);
      }
    } catch {
      // Ignore storage errors
    }
  }, [i18n]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [langMenuOpen]);

  const handleChangeLanguage = useCallback(
    (code: SupportedLang) => {
      void i18n.changeLanguage(code);
      setLangMenuOpen(false);
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, code);
      } catch {
        // Ignore storage errors
      }
    },
    [i18n],
  );

  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) ?? SUPPORTED_LANGUAGES[2]!;

  const [regions, setRegions] = useState<RegionInfo[]>([]);
  const [regionsLoading, setRegionsLoading] = useState(true);
  const [regionsError, setRegionsError] = useState<string | null>(null);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [activeLocation, setActiveLocation] = useState<StoredLocation>(
    initialLocation ?? {
      regionId: region,
      cityId: 'helsinki',
      cityName: 'Helsinki',
      country: 'FI',
      countryName: 'Finland',
      lat: 60.1699,
      lon: 24.9384,
      zoom: 13.8,
    },
  );
  const [regionRuntimeStatus, setRegionRuntimeStatus] = useState<RegionRuntimeStatus>('idle');

  const [connected, setConnected] = useState(false);
  const [fps, setFps] = useState<number | null>(null);
  const [counts, setCounts] = useState<VehicleCountsByMode>(EMPTY_COUNTS);
  const [selected, setSelected] = useState<UnifiedVehicle | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('free');
  const [headingLock, setHeadingLock] = useState(true);
  const [followSatelliteUnderlay, setFollowSatelliteUnderlay] = useState(false);
  const [routeDetail, setRouteDetail] = useState<VehicleRouteDetail | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [roadmapOpen, setRoadmapOpen] = useState(true);
  useEffect(() => {
    roadmapOpenRef.current = roadmapOpen;
  }, [roadmapOpen]);
  const [modes, setModes] = useState<TransportMode[]>(initialModes);
  const [mapStyleId, setMapStyleId] = useState<MapStyleId>('mapbox-3d');
  const [mapboxTheme, setMapboxTheme] = useState<MapboxStandardTheme>('default');
  const [basemapAttribution, setBasemapAttribution] = useState<string>(
    getMapStyleOption('mapbox-3d').attribution,
  );
  const [basemapError, setBasemapError] = useState<string | null>(null);
  const [vehicleRenderMode, setVehicleRenderMode] = useState<VehicleRenderMode>('auto');
  const { siteTheme, toggleSiteTheme } = useSiteTheme();
  const theme: 'light' | 'dark' = siteTheme;
  const [show3DModels, setShow3DModels] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);
  const [showUnderground, setShowUnderground] = useState(true);
  const [showLayoverUnits, setShowLayoverUnits] = useState(false);
  const [is3DTilt, setIs3DTilt] = useState(true);
  const [cameraState, setCameraState] = useState({ zoom: 13.8, pitch: 52, bearing: 0 });

  const [layersOpen, setLayersOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [active3DTileset, setActive3DTileset] = useState<City3DTilesetEntry | null>(null);
  const [tiles3DStatus, setTiles3DStatus] = useState<City3DTilesStatus>('idle');
  const [tiles3DError, setTiles3DError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [clickedStop, setClickedStop] = useState<ClickedStop | null>(null);
  const [selectedStopScreenPos, setSelectedStopScreenPos] = useState<{
    x: number;
    y: number;
    visible: boolean;
  } | null>(null);
  const [externalJourneyEndpoint, setExternalJourneyEndpoint] = useState<{
    field: 'origin' | 'destination';
    name: string;
    lat: number;
    lon: number;
    seq: number;
  } | null>(null);
  const externalEndpointSeqRef = useRef(0);
  const routeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [journeyAnchorRight, setJourneyAnchorRight] = useState(20);
  const [journeyPickingField, setJourneyPickingField] = useState<'origin' | 'destination' | null>(null);
  const [journeyPickedCoord, setJourneyPickedCoord] = useState<{
    field: 'origin' | 'destination';
    lat: number;
    lon: number;
    seq: number;
  } | null>(null);
  const journeyPickSeqRef = useRef(0);

  const handleStartJourneyPick = useCallback((field: 'origin' | 'destination') => {
    setJourneyPickingField(field);
    engineRef.current?.setMapPickMode((coord) => {
      journeyPickSeqRef.current += 1;
      setJourneyPickedCoord({
        field,
        lat: coord.lat,
        lon: coord.lon,
        seq: journeyPickSeqRef.current,
      });
      setJourneyPickingField(null);
      engineRef.current?.setMapPickMode(null);
    });
  }, []);

  const handleCancelJourneyPick = useCallback(() => {
    setJourneyPickingField(null);
    engineRef.current?.setMapPickMode(null);
  }, []);

  const handleUpdateJourneyPins = useCallback(
    (pins: {
      origin?: { lat: number; lon: number } | null;
      destination?: { lat: number; lon: number } | null;
    }) => {
      engineRef.current?.setJourneyPickPins(pins);
    },
    [],
  );

  const handleCloseJourney = useCallback(() => {
    setJourneyPickingField(null);
    engineRef.current?.setMapPickMode(null);
    engineRef.current?.setJourneyPickPins({ origin: null, destination: null });
    engineRef.current?.setJourneyOverlay(null, false);
    setJourneyOpen(false);
  }, []);

  useEffect(() => {
    if (!journeyOpen) return;
    const syncAnchor = () => {
      const rect = routeBtnRef.current?.getBoundingClientRect();
      if (rect && window.innerWidth > 768) {
        setJourneyAnchorRight(Math.max(12, Math.round(window.innerWidth - rect.right)));
      }
    };
    syncAnchor();
    window.addEventListener('resize', syncAnchor);
    return () => window.removeEventListener('resize', syncAnchor);
  }, [journeyOpen]);
  const filterStripRef = useRef<HTMLDivElement | null>(null);
  const filterDragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, dragged: false });
  const [filterDragging, setFilterDragging] = useState(false);
  const [locating, setLocating] = useState(false);
  const [userLocActive, setUserLocActive] = useState(false);
  const [locationToast, setLocationToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showLocationToast = useCallback((msg: string) => {
    setLocationToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLocationToast(null);
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const apiBase = useMemo(() => getRuntimeApiBase(), []);
  const wsUrl = useMemo(() => getRuntimeWsUrl(), []);
  const styleUrl =
    process.env.NEXT_PUBLIC_MAP_STYLE_URL ?? 'https://tiles.openfreemap.org/styles/liberty';
  const satelliteTileUrl = process.env.NEXT_PUBLIC_SATELLITE_TILE_URL;
  const mapboxAccessToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;

  // Fetch region catalog and open the city picker automatically on first visit (home only)
  useEffect(() => {
    let cancelled = false;
    const savedUserLoc = readSavedUserLocation();
    if (!initialLocation && !embedMode) {
      try {
        const savedRaw = window.localStorage.getItem(STORAGE_KEY);
        if (savedRaw) {
          const parsed = JSON.parse(savedRaw) as StoredLocation;
          if (parsed.regionId && parsed.cityName && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon)) {
            setActiveLocation(parsed);
          } else if (!savedUserLoc) {
            setCityPickerOpen(true);
          }
        } else if (pathname === '/' && !savedUserLoc) {
          setCityPickerOpen(true);
        }
      } catch {
        if (pathname === '/' && !savedUserLoc) setCityPickerOpen(true);
      }
    }

    (async () => {
      try {
        const res = await fetch(`${apiBase}/api/v1/regions`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { regions: RegionInfo[] };
        if (!cancelled) {
          setRegions(json.regions);
          setRegionsError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRegionsError(err instanceof Error ? err.message : 'Network error');
        }
      } finally {
        if (!cancelled) setRegionsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [apiBase, pathname]);

  // Backfill municipal bbox once catalog loads (covers returning localStorage sessions & route reloads)
  useEffect(() => {
    if (regions.length === 0 || activeLocation.cityId.endsWith(':all')) return;
    if (activeLocation.bbox) return;
    const reg = regions.find((r) => r.id === activeLocation.regionId);
    const city = reg?.cities.find((c) => c.id === activeLocation.cityId);
    if (city?.bbox) {
      engineRef.current?.setCityBounds(city.bbox);
    }
  }, [regions, activeLocation.regionId, activeLocation.cityId, activeLocation.bbox]);

  useEffect(() => {
    if (!containerRef.current) return;
    const savedUserLoc = !initialLocation ? readSavedUserLocation() : null;
    let initialCenter: [number, number] = initialLocation
      ? [initialLocation.lon, initialLocation.lat]
      : savedUserLoc
        ? [savedUserLoc.lon, savedUserLoc.lat]
        : [24.9384, 60.1699];
    let initialZoom = initialLocation?.zoom ?? (savedUserLoc ? 15.0 : 13.8);
    let initialRegion = initialLocation?.regionId ?? region;
    let initialCityBounds: BBox | null = initialLocation?.bbox ?? null;
    if (!initialLocation && !embedMode) {
      try {
        const savedRaw = window.localStorage.getItem(STORAGE_KEY);
        if (savedRaw) {
          const parsed = JSON.parse(savedRaw) as StoredLocation;
          if (parsed.regionId && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon)) {
            initialRegion = pathname === '/' ? parsed.regionId : region;
            if (!savedUserLoc && initialRegion === parsed.regionId) {
              initialCenter = [parsed.lon, parsed.lat];
              initialZoom = parsed.zoom || 13.6;
              initialCityBounds = parsed.bbox ?? null;
            }
          }
        }
      } catch {
        // Ignore storage access errors
      }
    }

    const postToRN = (msg: WebToRNMessage) => {
      const bridge = (
        window as unknown as { ReactNativeWebView?: { postMessage?: (data: string) => void } }
      ).ReactNativeWebView;
      if (bridge?.postMessage) {
        bridge.postMessage(serializeBridgeMessage(msg));
      }
    };

    // Always default the basemap to the light 'street' style; users choose 'dark' or 'satellite'
    // explicitly inside the Layers panel so UI light/dark toggles stay instant with zero tile reloads.
    const engine = new Transit3DEngine({
      container: containerRef.current,
      wsUrl,
      region: initialRegion,
      styleUrl,
      satelliteTileUrl,
      mapboxAccessToken,
      mapStyleId: 'mapbox-3d',
      vehicleRenderMode,
      modeLabels: badgeModeLabels,
      modes,
      theme: 'mapbox-3d',
      show3DModels,
      showMarkers,
      showUnderground,
      showAttributionControl: false,
      center: initialCenter,
      cityBounds: initialCityBounds,
      zoom: initialZoom,
      pitch: 52,
      quality:
        !embedMode && process.env.NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY ? 'high' : 'balanced',
      buildingFacadeDetail: process.env.NEXT_PUBLIC_BUILDING_FACADE_DETAIL !== 'false',
      google3DTilesApiKey: process.env.NEXT_PUBLIC_GOOGLE_3D_TILES_API_KEY,
      city3DTilesJson: process.env.NEXT_PUBLIC_CITY_3D_TILES_JSON,
      city3DTilesEnv: {
        NEXT_PUBLIC_TILES3D_FI_HELSINKI_URL: process.env.NEXT_PUBLIC_TILES3D_FI_HELSINKI_URL,
        NEXT_PUBLIC_TILES3D_EE_TALLINN_URL: process.env.NEXT_PUBLIC_TILES3D_EE_TALLINN_URL,
        NEXT_PUBLIC_TILES3D_NO_OSLO_URL: process.env.NEXT_PUBLIC_TILES3D_NO_OSLO_URL,
        NEXT_PUBLIC_TILES3D_DE_BERLIN_URL: process.env.NEXT_PUBLIC_TILES3D_DE_BERLIN_URL,
        NEXT_PUBLIC_TILES3D_US_NYC_URL: process.env.NEXT_PUBLIC_TILES3D_US_NYC_URL,
        NEXT_PUBLIC_TILES3D_JP_TOKYO_URL: process.env.NEXT_PUBLIC_TILES3D_JP_TOKYO_URL,
      },
      onActive3DTilesChange: setActive3DTileset,
      onActive3DTilesStatusChange: (s) => {
        setTiles3DStatus(s.status);
        setTiles3DError(s.error ?? null);
      },
      onBasemapStatusChange: (s) => {
        setBasemapAttribution(s.attribution);
        setBasemapError(s.error ?? null);
      },
      onReady: () => {
        postToRN({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'MAP_READY',
          payload: { engineVersion: '0.1.0', renderer: 'maplibre-three' },
        });
      },
      onStreamStatus: (status) => {
        setConnected(status.connected);
        setCounts(status.counts);
        postToRN({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'STREAM_STATUS',
          payload: {
            connected: status.connected,
            region: status.region,
            vehicleCount: status.vehicleCount,
          },
        });
      },
      onRegionStatus: (s) => {
        setRegionRuntimeStatus(s.status);
      },
      onVehicleSelected: (v) => {
        setSelected(v);
        postToRN({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'VEHICLE_SELECTED',
          payload: { vehicleId: v.id, snapshot: v },
        });
      },
      onSelectedVehicleUpdated: (v) => {
        setSelected(v);
      },
      onSelectedStopScreenPos: (pos) => {
        setSelectedStopScreenPos(pos);
      },
      onStopClick: (stop) => {
        setSelected(null);
        setClickedStop(stop);
        engineRef.current?.setSelectedStopPin({ lat: stop.lat, lon: stop.lon });
      },
      onVehicleDeselected: () => {
        setSelected(null);
        setRouteDetail(null);
        setCameraMode('free');
        postToRN({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'VEHICLE_DESELECTED',
        });
      },
      onCameraModeChange: (nextMode) => {
        setCameraMode(nextMode);
      },
      onFollowReleased: (vehicleId, reason) => {
        setCameraMode('free');
        postToRN({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'FOLLOW_RELEASED',
          payload: { vehicleId, reason },
        });
      },
      onCameraIdle: (cam) => {
        postToRN({
          version: BRIDGE_CONTRACT_VERSION,
          type: 'CAMERA_IDLE',
          payload: {
            bbox: cam.bbox,
            zoom: cam.zoom,
            pitch: cam.pitch,
            bearing: cam.bearing,
          },
        });
      },
      onCameraChange: (cam) => {
        setCameraState(cam);
        setIs3DTilt(cam.pitch > 15);
      },
      onFpsUpdate: (nextFps) => setFps(nextFps),
      onSelectedVehicleScreenPos: (pos) => {
        const el = inspectorCardRef.current;
        if (!el || typeof window === 'undefined') return;
        // Desktop PC: float info card with generous breathing room & dynamic pointer arrow toward vehicle
        if (window.innerWidth < 1024) {
          el.style.transform = '';
          delete el.dataset.arrowSide;
          return;
        }
        const cardW = el.offsetWidth || 368;
        const cardH = el.offsetHeight || 420;
        const gap = 74; // Clears the floating vehicle route badge cleanly
        const leftGuard = roadmapOpenRef.current ? 430 : 16;
        const rightGuard = 86;
        const topGuard = 136;
        const bottomGuard = 24;

        if (!pos || !pos.visible) {
          const tx = leftGuard;
          const ty = Math.max(topGuard, window.innerHeight - cardH - bottomGuard);
          el.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
          el.dataset.arrowSide = 'none';
          return;
        }

        // Choose best side based on viewport quadrant around the vehicle
        const spaceRight = window.innerWidth - rightGuard - (pos.x + gap);
        const spaceLeft = pos.x - gap - leftGuard;
        let arrowSide: 'left' | 'right' | 'top' | 'bottom' = 'left';
        let tx = pos.x + gap;
        let ty = pos.y - cardH * 0.5;

        if (spaceRight >= cardW) {
          arrowSide = 'left';
          tx = pos.x + gap;
        } else if (spaceLeft >= cardW) {
          arrowSide = 'right';
          tx = pos.x - gap - cardW;
        } else if (pos.y > window.innerHeight * 0.52) {
          arrowSide = 'bottom';
          tx = pos.x - cardW * 0.5;
          ty = pos.y - gap - cardH;
        } else {
          arrowSide = 'top';
          tx = pos.x - cardW * 0.5;
          ty = pos.y + gap;
        }

        tx = Math.max(leftGuard, Math.min(window.innerWidth - cardW - rightGuard, tx));
        ty = Math.max(topGuard, Math.min(window.innerHeight - cardH - bottomGuard, ty));

        el.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
        el.dataset.arrowSide = arrowSide;
        const arrowY = Math.max(36, Math.min(cardH - 36, pos.y - ty));
        const arrowX = Math.max(36, Math.min(cardW - 36, pos.x - tx));
        el.style.setProperty('--inspector-arrow-y', `${Math.round(arrowY)}px`);
        el.style.setProperty('--inspector-arrow-x', `${Math.round(arrowX)}px`);
      },
    });
    engineRef.current = engine;
    if (savedUserLoc) {
      setUserLocActive(true);
      engine.setUserLocation(savedUserLoc.lat, savedUserLoc.lon, savedUserLoc.accuracy, false);
    }
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // Initialize engine once per wsUrl/styleUrl
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsUrl, styleUrl]);

  const allModesActive = modes.length === ALL_MODES.length;

  const handleSelectAllModes = useCallback(() => {
    setModes(ALL_MODES);
    engineRef.current?.setFilters(ALL_MODES);
  }, []);

  const selectMode = useCallback((mode: TransportMode) => {
    // Direct exact selection: clicking Bus shows only Bus; clicking All shows everything.
    const next: TransportMode[] = [mode];
    setModes(next);
    engineRef.current?.setFilters(next);
  }, []);

  const handleSelectMapStyle = useCallback((next: MapStyleId) => {
    setMapStyleId(next);
    window.requestAnimationFrame(() => {
      engineRef.current?.setMapStyle(next);
    });
  }, []);

  // Full Zod-validated RN <-> WebView bridge command handler
  useEffect(() => {
    const postToRN = (msg: WebToRNMessage) => {
      const bridge = (
        window as unknown as { ReactNativeWebView?: { postMessage?: (data: string) => void } }
      ).ReactNativeWebView;
      if (bridge?.postMessage) {
        bridge.postMessage(serializeBridgeMessage(msg));
      }
    };

    const onMessage = (event: MessageEvent) => {
      const cmd = parseRNToWebMessage(event.data);
      if (!cmd) return;
      const engine = engineRef.current;

      switch (cmd.type) {
        case 'MAP_SET_THEME':
          handleSelectMapStyle(normalizeMapStyleId(cmd.payload.theme));
          break;
        case 'MAP_SET_BASEMAP':
          handleSelectMapStyle(normalizeMapStyleId(cmd.payload.basemap));
          break;
        case 'MAP_SET_REGION':
          if (engine) {
            engine.setActiveRegion(
              cmd.payload.region ?? activeLocation.regionId,
              cmd.payload.lat,
              cmd.payload.lon,
              cmd.payload.zoom,
              cmd.payload.pitch ?? 50,
            );
          }
          break;
        case 'MAP_SET_FILTERS':
          setModes(cmd.payload.modes);
          engine?.setFilters(cmd.payload.modes);
          if (typeof cmd.payload.routeQuery === 'string') {
            setSearchQuery(cmd.payload.routeQuery);
          }
          break;
        case 'MAP_FOLLOW_VEHICLE':
          if (cmd.payload.vehicleId) {
            engine?.setCameraMode(cmd.payload.mode ?? 'follow3d', cmd.payload.vehicleId);
          } else {
            engine?.setCameraMode('free');
          }
          break;
        case 'MAP_SELECT_VEHICLE':
          engine?.selectVehicle(cmd.payload.vehicleId, cmd.payload.flyTo ?? false);
          if (!cmd.payload.vehicleId) {
            setSelected(null);
            setRouteDetail(null);
            setCameraMode('free');
          }
          break;
        case 'MAP_SET_QUALITY':
          engine?.setQuality(cmd.payload.quality);
          break;
        case 'MAP_SET_OPTIONS':
          if (typeof cmd.payload.show3DModels === 'boolean') {
            setShow3DModels(cmd.payload.show3DModels);
            engine?.setShow3DModels(cmd.payload.show3DModels);
          }
          if (typeof cmd.payload.showMarkers === 'boolean') {
            setShowMarkers(cmd.payload.showMarkers);
            engine?.setShowMarkers(cmd.payload.showMarkers);
          }
          if (typeof cmd.payload.showUnderground === 'boolean') {
            setShowUnderground(cmd.payload.showUnderground);
            engine?.setShowUnderground(cmd.payload.showUnderground);
          }
          if (typeof cmd.payload.pitch === 'number') {
            setIs3DTilt(cmd.payload.pitch > 15);
            engine?.setPitch(cmd.payload.pitch);
          }
          if (cmd.payload.vehicleRenderMode) {
            setVehicleRenderMode(cmd.payload.vehicleRenderMode);
            engine?.setVehicleRenderMode(cmd.payload.vehicleRenderMode);
          }
          if (typeof cmd.payload.followSatelliteUnderlay === 'boolean') {
            setFollowSatelliteUnderlay(cmd.payload.followSatelliteUnderlay);
            engine?.setFollowSatelliteUnderlay(cmd.payload.followSatelliteUnderlay);
          }
          break;
        case 'MAP_SET_PAUSED':
          engine?.setPaused(cmd.payload.paused);
          break;
        case 'MAP_SET_USER_LOCATION':
          engine?.setUserLocation(
            cmd.payload.lat,
            cmd.payload.lon,
            cmd.payload.accuracyMeters ?? null,
            cmd.payload.flyTo ?? true,
            cmd.payload.zoom ?? 15.2,
          );
          break;
        case 'BRIDGE_PING':
          postToRN({
            version: BRIDGE_CONTRACT_VERSION,
            type: 'BRIDGE_PONG',
            payload: { ts: cmd.payload.ts },
          });
          break;
      }
    };

    window.addEventListener('message', onMessage);
    document.addEventListener('message', onMessage as EventListener);
    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('message', onMessage as EventListener);
    };
  }, [activeLocation.regionId, handleSelectMapStyle]);

  const handleSelectVehicleRenderMode = useCallback((next: VehicleRenderMode) => {
    setVehicleRenderMode(next);
    engineRef.current?.setVehicleRenderMode(next);
  }, []);

  const toggle3DModels = useCallback(() => {
    setShow3DModels((prev) => {
      const next = !prev;
      engineRef.current?.setShow3DModels(next);
      return next;
    });
  }, []);

  const toggleMarkers = useCallback(() => {
    setShowMarkers((prev) => {
      const next = !prev;
      engineRef.current?.setShowMarkers(next);
      return next;
    });
  }, []);

  const toggleUnderground = useCallback(() => {
    setShowUnderground((prev) => {
      const next = !prev;
      engineRef.current?.setShowUnderground(next);
      return next;
    });
  }, []);

  const toggleLayoverUnits = useCallback(() => {
    setShowLayoverUnits((prev) => {
      const next = !prev;
      engineRef.current?.setShowLayoverUnits(next);
      return next;
    });
  }, []);

  const handleSelectCity = useCallback(({ region: nextRegion, city }: SelectedLocation) => {
    const isWholeRegion = city.id.endsWith(':all');
    const nextBbox = isWholeRegion ? null : (city.bbox ?? null);
    const stored: StoredLocation = {
      regionId: nextRegion.id,
      cityId: city.id,
      cityName: city.name,
      country: nextRegion.country,
      countryName: nextRegion.countryName,
      lat: city.center.lat,
      lon: city.center.lon,
      zoom: city.zoom,
      bbox: nextBbox,
    };
    setActiveLocation(stored);
    setCityPickerOpen(false);
    setModes(ALL_MODES);
    setRegionRuntimeStatus('starting');
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      if (typeof window !== 'undefined') {
        const nextPath = isWholeRegion
          ? buildCityPath(nextRegion.country, nextRegion.id)
          : buildCityPath(nextRegion.country, city.name);
        if (window.location.pathname !== nextPath) {
          window.history.replaceState(null, '', nextPath);
        }
      }
    } catch {
      // Ignore storage/history write errors
    }
    engineRef.current?.setFilters(ALL_MODES);
    engineRef.current?.setActiveRegion(
      nextRegion.id,
      city.center.lat,
      city.center.lon,
      city.zoom,
      50,
      true,
      nextBbox,
    );
  }, []);

  const applyUserCoordinates = useCallback(
    (lat: number, lon: number, accuracy: number | null, flyTo: boolean) => {
      writeSavedUserLocation({ lat, lon, accuracy, ts: Date.now() });
      setUserLocActive(true);

      // If user is inside/near a different supported region, switch feeds to it automatically
      let best: SelectedLocation | null = null;
      let bestDistKm = Infinity;
      for (const r of regions) {
        for (const c of r.cities) {
          const dKm = haversineDistanceMeters(lat, lon, c.center.lat, c.center.lon) / 1000;
          if (dKm < bestDistKm) {
            bestDistKm = dKm;
            best = { region: r, city: c };
          }
        }
      }

      if (best && bestDistKm <= 80 && best.region.id !== activeLocation.regionId) {
        const stored: StoredLocation = {
          regionId: best.region.id,
          cityId: best.city.id,
          cityName: best.city.name,
          country: best.region.country,
          countryName: best.region.countryName,
          lat,
          lon,
          zoom: 15.2,
        };
        setActiveLocation(stored);
        setRegionRuntimeStatus('starting');
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        } catch {
          // Ignore storage errors
        }
        engineRef.current?.setActiveRegion(best.region.id, lat, lon, 15.2, 50, true, null);
        engineRef.current?.setUserLocation(lat, lon, accuracy, false);
        return;
      }

      engineRef.current?.setUserLocation(lat, lon, accuracy, flyTo, 15.2);
    },
    [regions, activeLocation.regionId],
  );

  // On reload, silently refresh user GPS if permission was already granted & location was saved before
  const autoLocatedRef = useRef(false);
  useEffect(() => {
    if (autoLocatedRef.current || initialLocation || typeof navigator === 'undefined') return;
    if (!navigator.geolocation || !readSavedUserLocation()) return;
    autoLocatedRef.current = true;

    const refresh = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          applyUserCoordinates(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy ?? null,
            true,
          );
        },
        () => {
          // Keep cached dot quietly on background refresh failure
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 60_000 },
      );
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (status.state === 'granted') refresh();
        })
        .catch(() => {
          // Skip background prompt on browsers without permissions query
        });
    } else {
      refresh();
    }
  }, [initialLocation, applyUserCoordinates]);

  const handleLocateUser = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showLocationToast(t('locationUnavailable'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setCityPickerOpen(false);
        applyUserCoordinates(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy ?? null,
          true,
        );
      },
      (err) => {
        setLocating(false);
        showLocationToast(err.code === 1 ? t('locationDenied') : t('locationUnavailable'));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
    );
  }, [applyUserCoordinates, showLocationToast, t]);

  const handleUseCurrentLocation = useCallback(() => {
    handleLocateUser();
  }, [handleLocateUser]);

  const toggleTilt = useCallback(() => {
    setIs3DTilt((prev) => {
      const next = !prev;
      engineRef.current?.setPitch(next ? 52 : 0);
      return next;
    });
  }, []);

  // Fetch complete route & stops automatically whenever a vehicle is selected
  useEffect(() => {
    if (!selected) {
      setRouteDetail(null);
      setRouteLoading(false);
      engineRef.current?.setRouteOverlay(null);
      return;
    }

    let cancelled = false;
    setRouteLoading(true);
    setRouteDetail(null);
    setRoadmapOpen(true);

    (async () => {
      try {
        const res = await fetch(
          `${apiBase}/api/v1/vehicles/${encodeURIComponent(selected.id)}/route`,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { route: VehicleRouteDetail };
        if (!cancelled) {
          setRouteDetail(json.route);
        }
      } catch {
        if (!cancelled) {
          setRouteDetail(null);
        }
      } finally {
        if (!cancelled) setRouteLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Re-fetch only when vehicle identity changes (not every GPS update)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, apiBase]);

  // Keep map route line & stop dots strictly in sync with Route Roadmap visibility
  useEffect(() => {
    if (roadmapOpen && routeDetail?.available) {
      engineRef.current?.setRouteOverlay(routeDetail, false);
    } else {
      engineRef.current?.setRouteOverlay(null);
    }
  }, [roadmapOpen, routeDetail]);

  const handleSetCameraMode = useCallback(
    (nextMode: CameraMode) => {
      if (!selected) return;
      const resolved = cameraMode === nextMode ? 'free' : nextMode;
      engineRef.current?.setCameraMode(resolved, selected.id);
    },
    [cameraMode, selected],
  );

  const handleToggleHeadingLock = useCallback(() => {
    setHeadingLock((prev) => {
      const next = !prev;
      engineRef.current?.setHeadingLock(next);
      return next;
    });
  }, []);

  const handleToggleFollowSatellite = useCallback(() => {
    setFollowSatelliteUnderlay((prev) => {
      const next = !prev;
      engineRef.current?.setFollowSatelliteUnderlay(next);
      return next;
    });
  }, []);

  const handleToggleLightDark = useCallback(() => {
    toggleSiteTheme();
  }, [toggleSiteTheme]);

  // Deduplicate search results strictly to at most 1 row per route + direction (max 2 directions per line)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !engineRef.current) return [];
    const all = engineRef.current.getVehiclesSnapshot();

    const groups = new Map<
      string,
      { vehicle: UnifiedVehicle; count: number; routeKey: string; dirCount: number }
    >();
    const dirsPerRoute = new Map<string, Set<string>>();

    for (const v of all) {
      const label = formatVehicleMarkerLabel(v.mode, v.route, 'full').toLowerCase();
      const hay = `${label} ${v.route ?? ''} ${v.headsign ?? ''} ${v.operator} ${v.mode}`.toLowerCase();
      if (!hay.includes(q)) continue;

      const routeKey = `${v.mode}:${v.route ?? v.id}`;
      const dirKey = (v.direction ?? v.headsign ?? 'default').trim().toLowerCase();
      const groupKey = `${routeKey}:${dirKey}`;

      const existing = groups.get(groupKey);
      if (existing) {
        existing.count++;
      } else {
        let dirSet = dirsPerRoute.get(routeKey);
        if (!dirSet) {
          dirSet = new Set();
          dirsPerRoute.set(routeKey, dirSet);
        }
        // Cap cleanly to 2 directions per line
        if (dirSet.size >= 2) continue;
        dirSet.add(dirKey);
        groups.set(groupKey, { vehicle: v, count: 1, routeKey, dirCount: dirSet.size });
      }
    }

    return Array.from(groups.values())
      .sort((a, b) => {
        const ra = (a.vehicle.route ?? '').toLowerCase();
        const rb = (b.vehicle.route ?? '').toLowerCase();
        const exactA = ra === q ? 0 : ra.startsWith(q) ? 1 : 2;
        const exactB = rb === q ? 0 : rb.startsWith(q) ? 1 : 2;
        if (exactA !== exactB) return exactA - exactB;
        return ra.localeCompare(rb, undefined, { numeric: true });
      })
      .slice(0, 10);
  }, [searchQuery, counts.total]);

  const handlePickSearchResult = (v: UnifiedVehicle) => {
    if (!modes.includes(v.mode)) {
      const nextModes = [...modes, v.mode];
      setModes(nextModes);
      engineRef.current?.setFilters(nextModes);
    }
    engineRef.current?.selectVehicle(v.id, true);
    setSearchQuery('');
    setSearchFocused(false);
  };

  const selectedLivery = selected ? resolveLivery(selected.asset.liveryId, selected.mode) : null;
  const routeColor = selectedLivery?.primary ?? routeDetail?.color ?? '#007AC9';
  const selectedDelay = selected ? formatDelay(selected.delaySeconds) : null;
  const selectedLabel = selected
    ? formatVehicleMarkerLabel(selected.mode, selected.route, 'full', badgeModeLabels)
    : '';
  const routeMetrics = useMemo(() => {
    if (!routeDetail?.available || !selected) return null;
    return computeRouteProgressAndEtas(routeDetail, selected);
  }, [routeDetail, selected]);

  // Smoothly auto-scroll the roadmap once when a new vehicle's route finishes loading
  useEffect(() => {
    if (!selected || !routeMetrics || !roadmapOpen || !roadmapListRef.current) return;
    if (lastScrolledVehicleRef.current === selected.id) return;
    lastScrolledVehicleRef.current = selected.id;
    const dotTop =
      (routeMetrics.segmentIndex + routeMetrics.segmentFraction) * ROADMAP_ROW_HEIGHT +
      ROADMAP_ROW_HEIGHT / 2;
    const container = roadmapListRef.current;
    container.scrollTo({
      top: Math.max(0, dotTop - container.clientHeight * 0.45),
      behavior: 'smooth',
    });
  }, [selected, routeMetrics, roadmapOpen]);

  if (embedMode) {
    return (
      <div className="map-viewport" data-map-theme={theme}>
        <div ref={containerRef} className="map-canvas" />
      </div>
    );
  }

  return (
    <div className="map-viewport" data-map-theme={theme}>
      <div ref={containerRef} className="map-canvas" />

      {/* Top Floating Bar: Left Brand/City/Live/Theme/Language · Right Search */}
      <header className="hud-top">
        <div className="hud-top-grid">
          <nav className="floating-nav-pill" aria-label="Primary navigation">
            <Link href="/" className="brand-mark">
              <img src="/logo-mark.png" alt="Interscope" className="brand-logo-img" width={28} height={28} />
              <span>Interscope</span>
            </Link>

            <span className="nav-divider" />

            <button
              type="button"
              className="city-trigger-pill"
              aria-label={t('viewerAria.changeCity')}
              onClick={() => setCityPickerOpen(true)}
            >
              <CountryFlag country={activeLocation.country} width={18} height={12} />
              <span>
                {translateCityName(
                  t,
                  activeLocation.cityId,
                  activeLocation.regionId,
                  activeLocation.cityName,
                )}
              </span>
              <span style={{ opacity: 0.55, fontSize: 11 }}>▾</span>
            </button>

            <span className="nav-divider" />

            <div className="status-badge" title={connected ? t('live') : t('connecting')}>
              <span className={`status-dot ${connected ? 'live' : 'offline'}`} />
              <span>
                {!connected
                  ? t('connecting')
                  : regionRuntimeStatus === 'starting' && counts.total === 0
                    ? t('loadingCity', { city: activeLocation.cityName })
                    : routeBanner
                      ? `${routeBanner} · ${counts.total}`
                      : `${t('live')} · ${counts.total}`}
              </span>
            </div>

            {fps !== null ? (
              <>
                <span className="nav-divider" />
                <div
                  className="status-badge"
                  title="Web map rendering FPS"
                  style={{
                    fontVariantNumeric: 'tabular-nums',
                    fontWeight: 650,
                    color: fps >= 50 ? '#22c55e' : fps >= 30 ? '#f59e0b' : '#ef4444',
                  }}
                >
                  {fps} FPS
                </div>
              </>
            ) : null}

            <span className="nav-divider" />

            <button
              type="button"
              className="theme-icon-btn"
              aria-label={theme === 'dark' ? t('lightTheme') : t('darkTheme')}
              title={theme === 'dark' ? t('lightTheme') : t('darkTheme')}
              onClick={handleToggleLightDark}
            >
              {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={15} />}
            </button>

            <div className="lang-dropdown-shell" ref={langMenuRef}>
              <button
                type="button"
                className={`lang-trigger-btn ${langMenuOpen ? 'open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                aria-label="Language"
                onClick={() => setLangMenuOpen((v) => !v)}
              >
                <CountryFlag country={currentLang.country} width={18} height={12} />
                <span className="lang-trigger-label">{currentLang.label}</span>
                <span className={`lang-chevron ${langMenuOpen ? 'up' : ''}`} aria-hidden="true">
                  ▾
                </span>
              </button>

              {langMenuOpen ? (
                <div className="lang-dropdown-menu" role="listbox" aria-label="Select language">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = currentLang.code === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`lang-option-item ${active ? 'active' : ''}`}
                        onClick={() => handleChangeLanguage(lang.code)}
                      >
                        <CountryFlag country={lang.country} width={20} height={14} />
                        <span className="lang-option-label">{lang.label}</span>
                        {active ? (
                          <span className="lang-option-check" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </nav>

          {/* Right Wide Search Pill + Separate Journey Planner Trigger */}
          <div className="search-shell-center" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="search-pill-wide" style={{ flex: 1 }}>
              <SearchIcon size={17} />
              <input
                type="text"
                className="search-input"
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchPlaceholder')}
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label={t('viewerAria.clearSearch')}
                  onClick={() => setSearchQuery('')}
                >
                  <CloseIcon size={12} />
                </button>
              ) : null}
            </div>

            <button
              ref={routeBtnRef}
              type="button"
              className="floating-nav-pill"
              aria-pressed={journeyOpen}
              title="Journey Planner (A → B)"
              onClick={() => {
                if (journeyOpen) {
                  handleCloseJourney();
                } else {
                  setJourneyOpen(true);
                }
              }}
              style={{
                height: 44,
                padding: '0 16px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                fontWeight: 600,
                fontSize: 13.5,
                cursor: 'pointer',
                border: journeyOpen ? '1px solid #2563EB' : undefined,
                background: journeyOpen ? '#2563EB' : undefined,
                color: journeyOpen ? '#ffffff' : 'var(--text-primary)',
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="6" cy="18" r="2.5" />
                <circle cx="18" cy="6" r="2.5" />
                <path d="M8.5 18H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.5" />
              </svg>
              <span>Route</span>
            </button>

            {searchFocused && searchQuery.trim().length > 0 ? (
              <div className="search-results-dropdown-wide" role="listbox">
                {searchResults.length > 0 ? (
                  searchResults.map(({ vehicle: v, count }) => {
                    const liv = resolveLivery(v.asset.liveryId, v.mode);
                    const lbl = formatVehicleMarkerLabel(v.mode, v.route, 'full', badgeModeLabels);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className="search-result-item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handlePickSearchResult(v);
                        }}
                      >
                        <div className="search-result-left">
                          <span
                            className="mode-chip-icon"
                            style={{ background: liv.primary, width: 30, height: 30 }}
                          >
                            <ModeIcon mode={v.mode} size={15} />
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="search-result-title">{lbl}</div>
                            <div className="search-result-sub">
                              {v.headsign ? t('toward', { dest: v.headsign }) : v.operator}
                            </div>
                          </div>
                        </div>
                        <span className="mode-chip-count">{t('activeCount', { count })}</span>
                      </button>
                    );
                  })
                ) : (
                  <div style={{ padding: '14px 16px', fontSize: 13.5, color: 'var(--text-muted)' }}>
                    {t('noResults', { query: searchQuery })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Mode Filter Chips (touch swipe, mouse wheel, and drag-scrollable on narrow viewports) */}
        <div
          ref={filterStripRef}
          className={`mode-filter-strip ${filterDragging ? 'dragging' : ''}`}
          role="group"
          aria-label="Transport mode filters"
          onWheel={(e) => {
            const el = filterStripRef.current;
            if (!el || el.scrollWidth <= el.clientWidth) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              el.scrollLeft += e.deltaY;
            }
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0 || !filterStripRef.current) return;
            filterDragRef.current = {
              active: true,
              startX: e.clientX,
              startScrollLeft: filterStripRef.current.scrollLeft,
              dragged: false,
            };
          }}
          onPointerMove={(e) => {
            const d = filterDragRef.current;
            const el = filterStripRef.current;
            if (!d.active || !el) return;
            const dx = e.clientX - d.startX;
            if (Math.abs(dx) > 5) {
              d.dragged = true;
              setFilterDragging(true);
            }
            if (d.dragged) {
              el.scrollLeft = d.startScrollLeft - dx;
            }
          }}
          onPointerUp={() => {
            filterDragRef.current.active = false;
            setFilterDragging(false);
          }}
          onPointerCancel={() => {
            filterDragRef.current.active = false;
            setFilterDragging(false);
          }}
          onClickCapture={(e) => {
            if (filterDragRef.current.dragged) {
              e.preventDefault();
              e.stopPropagation();
              filterDragRef.current.dragged = false;
            }
          }}
        >
          <button
            type="button"
            className={`mode-chip ${allModesActive ? 'active' : ''}`}
            aria-pressed={allModesActive}
            onClick={(e) => {
              e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
              handleSelectAllModes();
            }}
          >
            <span>{t('all')}</span>
            <span className="mode-chip-count">{counts.total}</span>
          </button>

          {ALL_MODES.map((m) => {
            const isSelectedOnly = !allModesActive && modes.length === 1 && modes[0] === m;
            const meta = MODE_META[m];
            return (
              <button
                key={m}
                type="button"
                className={`mode-chip ${isSelectedOnly ? 'active' : ''}`}
                aria-pressed={isSelectedOnly}
                onClick={(e) => {
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
                  selectMode(m);
                }}
              >
                <span className="mode-chip-icon" style={{ background: meta.color }}>
                  <ModeIcon mode={m} size={13} />
                </span>
                <span>{t(`modes.${m}`)}</span>
                <span className="mode-chip-count">{counts[m]}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Right Circular Map Controls + Layers & Switches Popover */}
      <aside className="map-controls-dock" aria-label="Map controls">
        {layersOpen ? (
          <div className="layers-popover" role="dialog" aria-label="Map display settings">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="eyebrow">
                <span className="eyebrow-dot" />
                {t('displayLayers')}
              </span>
              <button
                type="button"
                className="inspector-close-btn"
                style={{ width: 28, height: 28 }}
                aria-label="Close display panel"
                onClick={() => setLayersOpen(false)}
              >
                <CloseIcon size={13} />
              </button>
            </div>

            <div className="popover-section">
              <span className="popover-section-label">{t('mapStyle')}</span>
              <div className="map-style-cards" role="radiogroup" aria-label={t('mapStyle')}>
                {MAP_STYLE_OPTIONS.map((opt) => {
                  const active = mapStyleId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`map-style-card ${active ? 'active' : ''}`}
                      title={opt.description}
                      onClick={() => handleSelectMapStyle(opt.id)}
                    >
                      <span className="map-style-thumb">
                        <MapStylePreview id={opt.id} />
                      </span>
                      <span className="map-style-card-label">{opt.label}</span>
                      <span
                        style={{
                          fontSize: 9.5,
                          opacity: 0.65,
                          lineHeight: 1,
                          marginTop: 1,
                        }}
                      >
                        {opt.providerLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
              {mapStyleId === 'google-satellite' ? (
                <p className="satellite-archived-note">{t('satelliteArchivedNote')}</p>
              ) : null}
              {basemapError ? (
                <p className="satellite-archived-note" style={{ color: '#f97316' }}>
                  {basemapError}
                </p>
              ) : null}
              {mapStyleId === 'mapbox-3d' ||
              mapStyleId === 'mapbox-2d-overlay' ? (
                <div style={{ marginTop: 8 }}>
                  <span className="popover-section-label" style={{ display: 'block', marginBottom: 4 }}>
                    Mapbox Theme
                  </span>
                  <div className="segmented-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                    {(['default', 'faded', 'monochrome'] as const).map((th) => (
                      <button
                        key={th}
                        type="button"
                        className={`seg-btn ${mapboxTheme === th ? 'active' : ''}`}
                        onClick={() => {
                          setMapboxTheme(th);
                          engineRef.current?.setMapboxStandardTheme(th);
                        }}
                      >
                        {th === 'default' ? 'Default' : th === 'faded' ? 'Faded' : 'Mono'}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="popover-section">
              <span className="popover-section-label">{t('vehicleStyle')}</span>
              <div className="segmented-grid">
                {(
                  [
                    ['auto', 'auto'],
                    ['3d', '3d'],
                    ['icon2d', 'icon2d'],
                    ['illustration2d', 'illustration2d'],
                  ] as const
                ).map(([id, key]) => (
                  <button
                    key={id}
                    type="button"
                    className={`seg-btn ${vehicleRenderMode === id ? 'active' : ''}`}
                    onClick={() => handleSelectVehicleRenderMode(id)}
                  >
                    {t(`vehicleStyles.${key}`)}
                  </button>
                ))}
              </div>
              {vehicleRenderMode === 'illustration2d' ? (
                <span className="switch-desc" style={{ marginTop: 4 }}>
                  {t('illustrationNote')}
                </span>
              ) : null}
            </div>

            <div className="switch-list">
              <EditorialSwitch
                checked={showMarkers}
                label={t('routeBadges')}
                description={t('routeBadgesDesc')}
                onToggle={toggleMarkers}
              />
              <EditorialSwitch
                checked={showUnderground}
                label={t('undergroundLines')}
                description={t('undergroundLinesDesc')}
                onToggle={toggleUnderground}
              />
              <EditorialSwitch
                checked={showLayoverUnits}
                label="Yard / Non-revenue Units"
                description="Show parked or unassigned transit units"
                onToggle={toggleLayoverUnits}
              />
              <EditorialSwitch
                checked={is3DTilt}
                label={t('perspective3d')}
                description={t('perspective3dDesc')}
                onToggle={toggleTilt}
              />
            </div>

            <div className="zoom-readout">
              <span>{t('zoomLabel', { value: cameraState.zoom.toFixed(1) })}</span>
              <span>
                {vehicleRenderMode === '3d' ||
                (vehicleRenderMode === 'auto' && show3DModels && cameraState.zoom >= 12.4)
                  ? t('readout3dBadges')
                  : vehicleRenderMode === 'illustration2d'
                    ? t('readout2dVehicles')
                    : vehicleRenderMode === 'icon2d'
                      ? t('readout2dIcons')
                      : t('readoutBadgesOnly')}
              </span>
            </div>
            {active3DTileset ? (
              <p className="satellite-archived-note" style={{ marginTop: 0 }}>
                3D Buildings ({tiles3DStatus}): {active3DTileset.attribution} ({active3DTileset.license})
              </p>
            ) : tiles3DStatus === 'loading' ? (
              <p className="satellite-archived-note" style={{ marginTop: 0 }}>
                Loading regional 3D city mesh…
              </p>
            ) : null}
          </div>
        ) : null}

        {infoOpen ? (
          <div className="info-modal" role="dialog" aria-label="About Interscope">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="eyebrow">
                <span className="eyebrow-dot" />
                {t('aboutEyebrow')}
              </span>
              <button
                type="button"
                className="inspector-close-btn"
                style={{ width: 28, height: 28 }}
                aria-label="Close about panel"
                onClick={() => setInfoOpen(false)}
              >
                <CloseIcon size={13} />
              </button>
            </div>
            <h3>{t('aboutTitle')}</h3>
            <p>{t('aboutBody')}</p>
            <p style={{ fontSize: 12 }}>
              {t('aboutAttribution')} · Basemap: {basemapAttribution}
              {active3DTileset
                ? ` · 3D Buildings: ${active3DTileset.attribution} (${active3DTileset.license})`
                : ''}
            </p>
            <div className="info-links">
              <Link href="/api" className="pill-btn-secondary" style={{ height: 34, fontSize: 12.5 }}>
                {t('unifiedApiDocs')}
              </Link>
              <a
                href="https://www.hsl.fi/en/tickets-and-fares"
                target="_blank"
                rel="noreferrer"
                className="pill-btn-secondary"
                style={{ height: 34, fontSize: 12.5 }}
              >
                {t('hslTickets')}
              </a>
              <a
                href="https://www.vr.fi/en/tickets"
                target="_blank"
                rel="noreferrer"
                className="pill-btn-secondary"
                style={{ height: 34, fontSize: 12.5 }}
              >
                {t('vrTickets')}
              </a>
            </div>
          </div>
        ) : null}

        <div className="circle-btn-stack">
          <button
            type="button"
            className={`circle-control-btn ${layersOpen ? 'active' : ''}`}
            aria-label="Toggle map layers and switches"
            aria-expanded={layersOpen}
            title={t('viewerAria.displayLayers')}
            onClick={() => {
              setLayersOpen((v) => !v);
              setInfoOpen(false);
            }}
          >
            <LayersIcon size={18} />
          </button>

          <button
            type="button"
            className={`circle-control-btn ${is3DTilt ? 'active' : ''}`}
            aria-label={is3DTilt ? t('viewerAria.tiltTo2d') : t('viewerAria.tiltTo3d')}
            title={is3DTilt ? t('viewerAria.tiltTitle3d') : t('viewerAria.tiltTitle2d')}
            onClick={toggleTilt}
          >
            {is3DTilt ? '3D' : '2D'}
          </button>

          <button
            type="button"
            className="circle-control-btn zoom-step-btn"
            aria-label={t('viewerAria.zoomIn')}
            title={t('viewerAria.zoomIn')}
            onClick={() => engineRef.current?.zoomIn()}
          >
            <PlusIcon size={18} />
          </button>

          <button
            type="button"
            className="circle-control-btn zoom-step-btn"
            aria-label={t('viewerAria.zoomOut')}
            title={t('viewerAria.zoomOut')}
            onClick={() => engineRef.current?.zoomOut()}
          >
            <MinusIcon size={18} />
          </button>

          <button
            type="button"
            className="circle-control-btn"
            aria-label={t('viewerAria.resetNorth')}
            title={t('viewerAria.resetNorth')}
            onClick={() => engineRef.current?.resetBearing()}
          >
            <CompassIcon size={18} bearing={cameraState.bearing} />
          </button>

          <button
            type="button"
            className={`circle-control-btn ${userLocActive ? 'located' : ''} ${locating ? 'locating' : ''}`}
            aria-label={locating ? t('locating') : t('myLocation')}
            title={locating ? t('locating') : t('myLocation')}
            onClick={handleLocateUser}
          >
            <RecenterIcon size={18} />
          </button>

          <button
            type="button"
            className={`circle-control-btn ${infoOpen ? 'active' : ''}`}
            aria-label="About and data attribution"
            aria-expanded={infoOpen}
            title={t('viewerAria.aboutSources')}
            onClick={() => {
              setInfoOpen((v) => !v);
              setLayersOpen(false);
            }}
          >
            <InfoIcon size={17} />
          </button>
        </div>
      </aside>

      {/* Selected Vehicle Inspector + Floating Route Roadmap (hidden inside POV for clear windshield) */}
      {selected && selectedLivery && selectedDelay && cameraMode !== 'pov' ? (
        <div className="selected-dock">
          <section
            ref={inspectorCardRef}
            className="vehicle-inspector-card"
            aria-label="Selected vehicle details"
            style={{ borderColor: selectedLivery.primary }}
          >
            <span className="eyebrow">
              <span
                className="eyebrow-dot"
                style={{ background: selectedLivery.primary }}
              />
              {selected.operator} · {selected.status.toUpperCase()}
              {selected.position.level === 'underground' ? (
                <span className="level-badge">{t('underground')}</span>
              ) : null}
            </span>

            <div className="inspector-header">
              <div className="inspector-identity">
                <div
                  className="inspector-mode-avatar"
                  style={{ background: selectedLivery.primary }}
                >
                  <ModeIcon mode={selected.mode} size={22} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2 className="inspector-title">{selectedLabel}</h2>
                  <div className="inspector-headsign">
                    {routeDetail?.origin && routeDetail.destination
                      ? `${routeDetail.origin} → ${routeDetail.destination}`
                      : selected.headsign
                        ? `Toward ${selected.headsign}`
                        : selected.city}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="inspector-close-btn"
                aria-label="Close vehicle details"
                onClick={() => engineRef.current?.selectVehicle(null)}
              >
                <CloseIcon size={15} />
              </button>
            </div>

            {routeMetrics && (routeMetrics.currentStopName || routeMetrics.nextStopName) ? (
              <div className="telemetry-grid">
                <div className="telemetry-cell">
                  <span className="telemetry-label">{t('currentStop')}</span>
                  <span className="telemetry-value" style={{ fontSize: 13.5 }}>
                    {routeMetrics.currentStopName ?? '—'}
                  </span>
                </div>
                <div className="telemetry-cell">
                  <span className="telemetry-label">{t('nextStop')}</span>
                  <span className="telemetry-value" style={{ fontSize: 13.5 }}>
                    {routeMetrics.nextStopName ?? '—'}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="telemetry-grid">
              <div className="telemetry-cell">
                <span className="telemetry-label">{t('speed')}</span>
                <span className="telemetry-value">
                  {selected.position.speedMs !== null
                    ? `${Math.round(selected.position.speedMs * 3.6)} km/h`
                    : 'N/A'}
                </span>
              </div>
              <div className="telemetry-cell">
                <span className="telemetry-label">{t('schedule')}</span>
                <span className={`telemetry-value ${selectedDelay.delayed ? 'delayed' : ''}`}>
                  {selectedDelay.text === 'On time' ? t('onTime') : selectedDelay.text}
                </span>
              </div>
              <div className="telemetry-cell">
                <span className="telemetry-label">{t('heading')}</span>
                <span className="telemetry-value">
                  {selected.position.bearing !== null
                    ? `${Math.round(selected.position.bearing)}°`
                    : 'N/A'}
                </span>
              </div>
              <div className="telemetry-cell">
                <span className="telemetry-label">{t('vehicle')}</span>
                <span className="telemetry-value" style={{ fontSize: 13 }}>
                  {t(`models.${selected.asset.modelType}`, {
                    defaultValue: MODEL_LABELS[selected.asset.modelType] ?? selected.mode,
                  })}
                </span>
              </div>
            </div>

            {/* Clean 2-button tracking controls: Chase/Follow + Simulated POV */}
            <div className="camera-mode-grid-2" role="group" aria-label="Vehicle tracking modes">
              <button
                type="button"
                className={`mode-action-btn ${cameraMode === 'follow' || cameraMode === 'follow3d' ? 'active' : ''}`}
                aria-pressed={cameraMode === 'follow' || cameraMode === 'follow3d'}
                style={
                  cameraMode === 'follow' || cameraMode === 'follow3d'
                    ? {
                        background: selectedLivery.primary,
                        borderColor: selectedLivery.primary,
                        color: '#FFFFFF',
                      }
                    : undefined
                }
                onClick={() => handleSetCameraMode('follow3d')}
              >
                {cameraMode === 'follow' || cameraMode === 'follow3d' ? t('following') : t('follow')}
              </button>
              <button
                type="button"
                className="mode-action-btn pov"
                aria-pressed={false}
                title={t('simulatedPovSub')}
                onClick={() => handleSetCameraMode('pov')}
              >
                {t('pov')}
              </button>
            </div>

            {cameraMode === 'follow' || cameraMode === 'follow3d' ? (
              <div className="heading-lock-row">
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {t('rotateWithHeading')}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={headingLock}
                  aria-label={t('rotateWithHeading')}
                  className="editorial-switch"
                  style={{ transform: 'scale(0.86)' }}
                  onClick={handleToggleHeadingLock}
                >
                  <span className="editorial-switch-thumb" />
                </button>
              </div>
            ) : null}

            {routeLoading ? (
              <div className="route-note">{t('loadingRoute')}</div>
            ) : routeDetail && !routeDetail.available && routeDetail.note ? (
              <div className="route-note">{routeDetail.note}</div>
            ) : null}

            <div className="inspector-actions">
              {routeDetail?.available ? (
                <button
                  type="button"
                  className="pill-btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => setRoadmapOpen((v) => !v)}
                >
                  {roadmapOpen ? t('hideRoadmap') : t('showRoadmap')}
                </button>
              ) : null}
              {classifyVehicleOperationalState(selected).operationalState !== 'layover' ? (
                <a
                  href={getOperatorTicketUrl(selected.region, selected.operator)}
                  target="_blank"
                  rel="noreferrer"
                  className="pill-btn-secondary"
                  style={{ flex: 1 }}
                >
                  {t('tickets')}
                </a>
              ) : (
                <span
                  className="pill-btn-secondary"
                  style={{ flex: 1, opacity: 0.55, cursor: 'default', pointerEvents: 'none' }}
                >
                  Non-revenue / Layover
                </span>
              )}
            </div>

            <div className="inspector-attribution">
              <span>{selected.attribution.source}</span>
              <span>{selected.attribution.license}</span>
            </div>
          </section>

          {/* Floating Vertical Route Roadmap with Live Moving Vehicle Dot */}
          {routeDetail?.available && roadmapOpen && routeMetrics ? (
            <aside
              className="roadmap-float-card"
              aria-label={t('routeRoadmap')}
              style={{ borderColor: routeColor }}
            >
              <div className="roadmap-header">
                <div>
                  <span className="eyebrow">
                    <span className="eyebrow-dot" style={{ background: routeColor }} />
                    {t('routeRoadmap')}
                  </span>
                  <div className="roadmap-route-name">
                    {selectedLabel}
                    {routeDetail.origin && routeDetail.destination
                      ? ` · ${routeDetail.origin} → ${routeDetail.destination}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="inspector-close-btn"
                  style={{ width: 28, height: 28 }}
                  aria-label={t('hideRoadmap')}
                  onClick={() => setRoadmapOpen(false)}
                >
                  <CloseIcon size={13} />
                </button>
              </div>

              <div className="roadmap-timeline" ref={roadmapListRef}>
                {/* Continuous live moving vehicle marker dot on the spine */}
                <span
                  className="roadmap-live-dot"
                  aria-hidden="true"
                  style={{
                    top: `${(routeMetrics.segmentIndex + routeMetrics.segmentFraction) * ROADMAP_ROW_HEIGHT + ROADMAP_ROW_HEIGHT / 2}px`,
                    background: routeColor,
                    boxShadow: `0 0 0 4px var(--surface-card), 0 0 12px ${routeColor}`,
                  }}
                />
                {routeDetail.stops.map((s, idx) => {
                  const status = routeMetrics.liveStatuses[idx] ?? s.status;
                  const eta = routeMetrics.etas.get(s.id);
                  const isFirst = idx === 0;
                  const isLast = idx === routeDetail.stops.length - 1;
                  const passedTop = idx <= routeMetrics.segmentIndex;
                  const passedBottom = idx < routeMetrics.segmentIndex;
                  return (
                    <div key={s.id} className={`roadmap-stop-item ${status}`}>
                      <div className="roadmap-rail" aria-hidden="true">
                        <span
                          className="roadmap-seg top"
                          style={{
                            background: isFirst ? 'transparent' : routeColor,
                            opacity: passedTop ? 0.35 : 0.9,
                          }}
                        />
                        <span
                          className={`roadmap-node ${status}`}
                          style={{
                            background:
                              status === 'passed' ? routeColor : 'var(--surface-card)',
                            borderColor: routeColor,
                          }}
                        />
                        <span
                          className="roadmap-seg bottom"
                          style={{
                            background: isLast ? 'transparent' : routeColor,
                            opacity: passedBottom ? 0.35 : 0.9,
                          }}
                        />
                      </div>
                      <span className="roadmap-stop-label">{s.name}</span>
                      {eta ? (
                        <span
                          className={`roadmap-eta ${status === 'current' ? 'now' : ''}`}
                          style={
                            status === 'current'
                              ? { background: routeColor, color: '#FFFFFF' }
                              : undefined
                          }
                        >
                          {status === 'current' ? t('now') : eta}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className="roadmap-footer">
                <span>
                  {t('stopsCount', { count: routeDetail.stops.length })}
                  {routeMetrics.totalKm > 0 ? ` · ${routeMetrics.totalKm.toFixed(1)} km` : ''}
                </span>
                <span>
                  {routeDetail.geometrySource === 'official_shape'
                    ? t('officialShape')
                    : t('stopOrder')}
                </span>
              </div>
            </aside>
          ) : null}
        </div>
      ) : null}

      {/* Lightweight Windshield / A-pillar Cabin Frame Overlay in First-Person POV */}
      {selected && cameraMode === 'pov' ? (
        <>
          <div className="pov-windshield-overlay" aria-hidden="true">
            <div className="pov-top-tint" />
            <div className="pov-pillar left" />
            <div className="pov-pillar right" />
            <div className="pov-dash-sill" />
          </div>
          <div className="pov-hud-bar" role="region" aria-label="Simulated POV controls">
            <div className="pov-hud-info">
              <span
                className="pov-pill-tag"
                style={selectedLivery ? { background: selectedLivery.primary } : undefined}
              >
                {t('simulatedPov')}
              </span>
              <strong style={{ fontSize: 14 }}>{selectedLabel}</strong>
              <span className="pov-hud-sub">
                {selected.position.speedMs !== null
                  ? `${Math.round(selected.position.speedMs * 3.6)} km/h`
                  : t('live')}{' '}
                · {t('simulatedPovSub')}
              </span>
            </div>
            <div className="pov-hud-actions">
              <button
                type="button"
                className="mode-action-btn"
                onClick={() => handleSetCameraMode('follow3d')}
              >
                {t('chase')}
              </button>
              <button
                type="button"
                className="mode-action-btn active"
                onClick={() => engineRef.current?.setCameraMode('free')}
              >
                {t('exitPov')}
              </button>
            </div>
          </div>
        </>
      ) : null}

      {basemapError ? (
        <div className="location-toast" role="status" aria-live="polite">
          {basemapError}
        </div>
      ) : mapStyleId === 'google-satellite' && tiles3DStatus === 'fallback' && tiles3DError ? (
        <div className="location-toast" role="status" aria-live="polite">
          Satellite 3D unavailable: {tiles3DError}
        </div>
      ) : locationToast ? (
        <div className="location-toast" role="status" aria-live="polite">
          {locationToast}
        </div>
      ) : null}

      <JourneyPlannerDrawer
        open={journeyOpen}
        apiBase={apiBase}
        regionId={activeLocation.regionId}
        cityName={activeLocation.cityName}
        cityCenter={{ lat: activeLocation.lat, lon: activeLocation.lon }}
        anchorRightPx={journeyAnchorRight}
        pickingField={journeyPickingField}
        pickedCoord={journeyPickedCoord}
        externalEndpoint={externalJourneyEndpoint}
        onStartPick={handleStartJourneyPick}
        onCancelPick={handleCancelJourneyPick}
        onUpdatePins={handleUpdateJourneyPins}
        onClose={handleCloseJourney}
        onSelectItinerary={(legs: JourneyOverlayLeg[] | null, fitBounds = false) => {
          engineRef.current?.setJourneyOverlay(legs, fitBounds);
        }}
      />

      <StationInspectorSheet
        stop={clickedStop}
        anchorPos={selectedStopScreenPos}
        apiBase={apiBase}
        regionId={activeLocation.regionId}
        onClose={() => {
          setClickedStop(null);
          setSelectedStopScreenPos(null);
          engineRef.current?.setSelectedStopPin(null);
        }}
        onSetAsFrom={(place) => {
          externalEndpointSeqRef.current += 1;
          setExternalJourneyEndpoint({
            field: 'origin',
            ...place,
            seq: externalEndpointSeqRef.current,
          });
          setJourneyOpen(true);
          setClickedStop(null);
          setSelectedStopScreenPos(null);
          engineRef.current?.setSelectedStopPin(null);
        }}
        onSetAsTo={(place) => {
          externalEndpointSeqRef.current += 1;
          setExternalJourneyEndpoint({
            field: 'destination',
            ...place,
            seq: externalEndpointSeqRef.current,
          });
          setJourneyOpen(true);
          setClickedStop(null);
          setSelectedStopScreenPos(null);
          engineRef.current?.setSelectedStopPin(null);
        }}
        onSelectDeparture={(dep) => {
          const found = engineRef.current?.selectClosestLiveVehicleByRoute(
            dep.routeLabel,
            dep.mode,
            dep.lat,
            dep.lon,
          );
          if (found) {
            setClickedStop(null);
            setSelectedStopScreenPos(null);
          } else {
            showLocationToast(`No live ${dep.routeLabel} vehicle active nearby.`);
          }
        }}
      />

      <CityPickerModal
        open={cityPickerOpen}
        regions={regions}
        loading={regionsLoading}
        error={regionsError}
        activeRegionId={activeLocation.regionId}
        activeCityId={activeLocation.cityId}
        onClose={() => setCityPickerOpen(false)}
        onSelect={handleSelectCity}
        onUseCurrentLocation={handleUseCurrentLocation}
      />
    </div>
  );
}
