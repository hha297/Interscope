'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import type { TransportMode, UnifiedVehicle, VehicleRouteDetail } from '@interscope/shared-types';
import {
  Transit3DEngine,
  formatVehicleMarkerLabel,
  resolveLivery,
} from '@interscope/transit-3d';
import { getRuntimeApiBase, getRuntimeWsUrl } from '@/lib/runtimeUrls';
import { CloseIcon, ModeIcon } from './TransitIcons';

interface PreviewCity {
  region: string;
  country: string;
  label: string;
  href: string;
  lat: number;
  lon: number;
  zoom: number;
  modes?: TransportMode[];
}

export const PREVIEW_CITIES: PreviewCity[] = [
  {
    region: 'fi-hsl',
    country: 'FI',
    label: 'Helsinki',
    href: '/fi/helsinki',
    lat: 60.1719,
    lon: 24.9414,
    zoom: 14.0,
    // Keep preview silky smooth by showcasing Helsinki's signature rail/tram/ferry network
    modes: ['tram', 'metro', 'train', 'ferry'],
  },
  {
    region: 'ee-tallinn',
    country: 'EE',
    label: 'Tallinn',
    href: '/ee/tallinn',
    lat: 59.437,
    lon: 24.7536,
    zoom: 13.4,
  },
  {
    region: 'no-bergen',
    country: 'NO',
    label: 'Bergen',
    href: '/no/bergen',
    lat: 60.3913,
    lon: 5.3221,
    zoom: 13.2,
  },
];

const ALL_MODES: TransportMode[] = ['bus', 'tram', 'metro', 'train', 'ferry'];

interface LandingMapPreviewProps {
  activeCity: PreviewCity;
  siteTheme: 'light' | 'dark';
  onStatusChange?: (connected: boolean, count: number) => void;
}

export function LandingMapPreview({
  activeCity,
  siteTheme,
  onStatusChange,
}: LandingMapPreviewProps) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Transit3DEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [liveCount, setLiveCount] = useState(0);
  const [selectedVehicle, setSelectedVehicle] = useState<UnifiedVehicle | null>(null);
  const [routeDetail, setRouteDetail] = useState<VehicleRouteDetail | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [feedNotice, setFeedNotice] = useState<string | null>(null);

  const apiBase = getRuntimeApiBase();
  const wsUrl = getRuntimeWsUrl();
  const styleUrl =
    process.env.NEXT_PUBLIC_MAP_STYLE_URL ?? 'https://tiles.openfreemap.org/styles/liberty';
  const satelliteTileUrl = process.env.NEXT_PUBLIC_SATELLITE_TILE_URL;
  const mapboxAccessToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;

  useEffect(() => {
    if (!containerRef.current) return;
    const engine = new Transit3DEngine({
      container: containerRef.current,
      wsUrl,
      region: activeCity.region,
      styleUrl,
      satelliteTileUrl,
      mapboxAccessToken,
      // Mirror full map quality & flagship basemap (multi-car consists + realistic vehicle lengths)
      mapStyleId: mapboxAccessToken ? 'mapbox-3d' : 'open-bright',
      modes: activeCity.modes ?? ALL_MODES,
      quality: 'high',
      showAttributionControl: false,
      center: [activeCity.lon, activeCity.lat],
      zoom: activeCity.zoom,
      pitch: 52,
      onReady: () => setReady(true),
      onVehicleSelected: (v) => setSelectedVehicle(v),
      onSelectedVehicleUpdated: (v) => setSelectedVehicle(v),
      onVehicleDeselected: () => {
        setSelectedVehicle(null);
        setRouteDetail(null);
        setRouteLoading(false);
      },
      onStreamStatus: (st) => {
        setLiveCount(st.vehicleCount);
        onStatusChange?.(st.connected, st.vehicleCount);
      },
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // Initialize once; switching preview chips/theme updates engine cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsUrl, styleUrl]);

  // Pause continuous WebGL repainting when preview scrolls off-screen to prevent lag
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        engineRef.current?.setPaused(!entry?.isIntersecting);
      },
      { threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!ready || !engineRef.current) return;
    setSelectedVehicle(null);
    setRouteDetail(null);
    setRouteLoading(false);
    setFeedNotice(null);
    engineRef.current.setRouteOverlay(null);
    // Jump immediately across countries to avoid stalling FPS on intermediate 3D vector tiles
    engineRef.current.setActiveRegion(
      activeCity.region,
      activeCity.lat,
      activeCity.lon,
      activeCity.zoom,
      52,
      false,
    );
    engineRef.current.setFilters(activeCity.modes ?? ALL_MODES);
  }, [activeCity, ready]);

  // Surface honest upstream feed error when a preview region reports 0 live vehicles
  useEffect(() => {
    if (!ready || liveCount > 0) {
      if (liveCount > 0) setFeedNotice(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`${apiBase}/api/v1/health`);
        if (!res.ok) return;
        const json = (await res.json()) as {
          adapters?: Array<{ region: string; status: string; lastError: string | null; vehicleCount: number }>;
        };
        const adapter = json.adapters?.find((a) => a.region === activeCity.region);
        if (!cancelled && adapter && adapter.vehicleCount === 0 && adapter.lastError) {
          setFeedNotice(t('preview.feedUnavailable', { error: adapter.lastError }));
        }
      } catch {
        // Ignore transient health lookup failure
      }
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, activeCity.region, liveCount, apiBase]);

  // Preview map intentionally stays on the light 'street' style to avoid MapLibre style reloads on theme toggle.
  void siteTheme;

  // Fetch route geometry & stops when a vehicle is clicked inside the preview map
  useEffect(() => {
    if (!selectedVehicle) {
      setRouteDetail(null);
      setRouteLoading(false);
      engineRef.current?.setRouteOverlay(null);
      return;
    }

    let cancelled = false;
    setRouteLoading(true);
    setRouteDetail(null);
    engineRef.current?.setRouteOverlay(null);

    (async () => {
      try {
        const res = await fetch(
          `${apiBase}/api/v1/vehicles/${encodeURIComponent(selectedVehicle.id)}/route`,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { route: VehicleRouteDetail };
        if (!cancelled) {
          setRouteDetail(json.route);
          engineRef.current?.setRouteOverlay(json.route?.available ? json.route : null, false);
        }
      } catch {
        if (!cancelled) {
          setRouteDetail(null);
          engineRef.current?.setRouteOverlay(null);
        }
      } finally {
        if (!cancelled) setRouteLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Re-fetch only when vehicle identity changes, not on every GPS update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVehicle?.id, apiBase]);

  // Allow pressing Escape to dismiss the selected vehicle inside the preview
  useEffect(() => {
    if (!selectedVehicle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        engineRef.current?.selectVehicle(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedVehicle]);

  const livery = selectedVehicle
    ? resolveLivery(selectedVehicle.asset.liveryId, selectedVehicle.mode)
    : null;
  const routeLabel = selectedVehicle
    ? formatVehicleMarkerLabel(selectedVehicle.mode, selectedVehicle.route, 'full')
    : '';
  const subline = (() => {
    if (!selectedVehicle) return '';
    if (routeLoading) return t('preview.loadingRoute');
    if (routeDetail?.available) {
      const span =
        routeDetail.origin && routeDetail.destination
          ? `${routeDetail.origin} → ${routeDetail.destination}`
          : selectedVehicle.headsign
            ? t('toward', { dest: selectedVehicle.headsign })
            : selectedVehicle.operator;
      return routeDetail.stops.length > 0
        ? `${span} · ${t('preview.stopsInline', { count: routeDetail.stops.length })}`
        : span;
    }
    if (routeDetail && !routeDetail.available) {
      return routeDetail.note ?? t('preview.routeUnavailable');
    }
    return selectedVehicle.headsign
      ? t('toward', { dest: selectedVehicle.headsign })
      : selectedVehicle.operator;
  })();

  return (
    <div ref={wrapperRef} className="lp-preview-canvas">
      <div ref={containerRef} className="lp-preview-canvas" />

      {feedNotice && !selectedVehicle ? (
        <div className="lp-preview-feed-notice" role="status" aria-live="polite">
          {feedNotice}
        </div>
      ) : null}

      {selectedVehicle && livery ? (
        <div
          className="lp-preview-selected-pill"
          style={{ borderColor: livery.primary }}
          role="status"
          aria-live="polite"
        >
          <span
            className="lp-preview-selected-icon"
            style={{ backgroundColor: livery.primary }}
            aria-hidden="true"
          >
            <ModeIcon mode={selectedVehicle.mode} size={15} />
          </span>

          <div className="lp-preview-selected-meta">
            <strong>{routeLabel}</strong>
            <span>{subline}</span>
          </div>

          <button
            type="button"
            className="lp-preview-selected-close"
            aria-label={t('preview.clearSelection')}
            title={t('preview.clearTitle')}
            onClick={() => engineRef.current?.selectVehicle(null)}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
