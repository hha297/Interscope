'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TransportMode } from '@interscope/shared-types';
import type { JourneyOverlayLeg } from '@interscope/transit-3d';
import { CloseIcon, RecenterIcon } from './TransitIcons';

export interface JourneyPlace {
  name: string;
  subtitle?: string;
  lat: number;
  lon: number;
}

export type PickingField = 'origin' | 'destination' | null;

export interface JourneyItinerary {
  id: string;
  label: string;
  durationMin: number;
  distanceKm: number;
  walkMeters: number;
  walkMin: number;
  transfers: number;
  departTime: string;
  arriveTime: string;
  firstTransitDepartTime: string;
  firstTransitStop: string;
  legs: Array<
    JourneyOverlayLeg & {
      startTimeMs?: number;
      endTimeMs?: number;
      intermediateStopCount?: number;
    }
  >;
}

interface JourneyPlannerDrawerProps {
  open: boolean;
  apiBase: string;
  regionId: string;
  cityName: string;
  cityCenter: { lat: number; lon: number };
  anchorRightPx?: number;
  pickingField: PickingField;
  pickedCoord: { field: 'origin' | 'destination'; lat: number; lon: number; seq: number } | null;
  externalEndpoint?: {
    field: 'origin' | 'destination';
    name: string;
    lat: number;
    lon: number;
    seq: number;
  } | null;
  onStartPick: (field: 'origin' | 'destination') => void;
  onCancelPick: () => void;
  onUpdatePins: (pins: {
    origin?: { lat: number; lon: number } | null;
    destination?: { lat: number; lon: number } | null;
  }) => void;
  onClose: () => void;
  onSelectItinerary: (legs: JourneyOverlayLeg[] | null, fitBounds?: boolean) => void;
}

const HSL_TRUNK_BUS_ROUTES = new Set([
  '20', '30', '40',
  '200', '300', '400',
  '500', '510', '520', '530', '550', '560', '570',
  '600',
]);

const MODE_COLORS: Record<'walk' | TransportMode, string> = {
  walk: '#64748B',
  bus: '#007AC9',
  tram: '#008151',
  metro: '#CA4000',
  train: '#8C4799',
  ferry: '#007A99',
};

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function addMinutes(base: Date, mins: number): string {
  return formatClock(new Date(base.getTime() + mins * 60_000));
}

/** Extract short route code without redundant mode words ("Train I" -> "I", "Bus 560" -> "560"). */
function shortRouteCode(leg: JourneyOverlayLeg): string {
  const raw = (leg.routeLabel ?? '').trim();
  if (!raw) return leg.mode.charAt(0).toUpperCase();
  const stripped = raw.replace(/^(bus|tram|train|metro|ferry|rail)\s+/i, '').trim();
  return stripped || raw;
}

function formatWalkDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${meters} m`;
}

async function searchPlaces(
  query: string,
  center: { lat: number; lon: number },
): Promise<JourneyPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
  if (mapboxToken) {
    try {
      const url =
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json` +
        `?access_token=${encodeURIComponent(mapboxToken)}` +
        `&autocomplete=true&limit=6&proximity=${center.lon},${center.lat}` +
        `&types=address,poi,place,locality,neighborhood,postcode`;
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as {
          features?: Array<{
            text?: string;
            place_name?: string;
            center?: [number, number];
          }>;
        };
        const results = (json.features ?? [])
          .filter((f) => Array.isArray(f.center) && f.center.length === 2)
          .map((f) => ({
            name: f.text ?? f.place_name ?? q,
            subtitle: f.place_name
              ? f.place_name.split(',').slice(1, 3).join(',').trim()
              : undefined,
            lon: f.center![0],
            lat: f.center![1],
          }));
        if (results.length > 0) return results;
      }
    } catch {
      // Fallback to Photon below
    }
  }

  try {
    const url =
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}` +
      `&lat=${center.lat}&lon=${center.lon}&limit=6`;
    const res = await fetch(url);
    if (res.ok) {
      const json = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            street?: string;
            housenumber?: string;
            city?: string;
            district?: string;
            country?: string;
          };
        }>;
      };
      return (json.features ?? [])
        .filter((f) => Array.isArray(f.geometry?.coordinates))
        .map((f) => {
          const p = f.properties ?? {};
          const primary =
            p.name ?? [p.street, p.housenumber].filter(Boolean).join(' ') ?? q;
          const subtitle = [p.district, p.city, p.country].filter(Boolean).join(', ');
          return {
            name: primary,
            subtitle: subtitle || undefined,
            lon: f.geometry!.coordinates![0],
            lat: f.geometry!.coordinates![1],
          };
        });
    }
  } catch {
    // Ignore offline failures
  }
  return [];
}

/**
 * Reverse-geocodes map-picked coordinates into a readable label.
 * Uses Mapbox Geocoding API when configured, Photon (OSM) fallback, then raw lat/lon.
 */
async function reverseGeocode(lat: number, lon: number): Promise<JourneyPlace> {
  const coordFallback = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
  if (mapboxToken) {
    try {
      const url =
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${lon},${lat}.json` +
        `?access_token=${encodeURIComponent(mapboxToken)}&limit=1&types=address,poi,neighborhood,place`;
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as {
          features?: Array<{ text?: string; place_name?: string }>;
        };
        const first = json.features?.[0];
        if (first) {
          return {
            name: first.text ?? first.place_name ?? coordFallback,
            subtitle: first.place_name
              ? first.place_name.split(',').slice(1, 3).join(',').trim()
              : undefined,
            lat,
            lon,
          };
        }
      }
    } catch {
      // Fallback to Photon below
    }
  }

  try {
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`;
    const res = await fetch(url);
    if (res.ok) {
      const json = (await res.json()) as {
        features?: Array<{
          properties?: {
            name?: string;
            street?: string;
            housenumber?: string;
            city?: string;
            district?: string;
          };
        }>;
      };
      const p = json.features?.[0]?.properties;
      if (p) {
        const primary =
          p.name ??
          [p.street, p.housenumber].filter(Boolean).join(' ') ??
          coordFallback;
        const subtitle = [p.district, p.city].filter(Boolean).join(', ');
        return { name: primary || coordFallback, subtitle: subtitle || undefined, lat, lon };
      }
    }
  } catch {
    // Fallback to raw coordinates
  }

  return { name: coordFallback, lat, lon };
}

/* ── Compact crisp inline mode icons (no text labels needed) ─────────── */

function ModeGlyph({ mode, size = 12 }: { mode: 'walk' | TransportMode; size?: number }) {
  if (mode === 'walk') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="4.5" r="2" fill="currentColor" stroke="none" />
        <path d="M9 21l2-7-2-3 4-3 3 3 2 2" />
        <path d="M11 14l4 2 1 5" />
      </svg>
    );
  }
  if (mode === 'tram') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 3h8" />
        <path d="M12 3v3" />
        <rect x="6" y="6" width="12" height="12" rx="3" />
        <path d="M6 12h12" />
        <path d="M9 18l-2 3" />
        <path d="M15 18l2 3" />
      </svg>
    );
  }
  if (mode === 'train') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="3" width="14" height="14" rx="3" />
        <path d="M5 11h14" />
        <path d="M9 17l-3 4" />
        <path d="M15 17l3 4" />
        <circle cx="9" cy="14" r="1" fill="currentColor" stroke="none" />
        <circle cx="15" cy="14" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (mode === 'metro') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M8 16V8l4 5 4-5v8" />
      </svg>
    );
  }
  if (mode === 'ferry') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 17c1.5 1.5 3.5 1.5 5 0s3.5-1.5 5 0 3.5 1.5 5 0" />
        <path d="M6 14l2-6h8l2 6" />
        <path d="M10 8V5h4v3" />
      </svg>
    );
  }
  // Bus (default)
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="13" rx="3" />
      <path d="M4 11h16" />
      <circle cx="8.5" cy="14.2" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="14.2" r="1" fill="currentColor" stroke="none" />
      <path d="M7 17v3" />
      <path d="M17 17v3" />
    </svg>
  );
}

function MapPinPickIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
      <circle cx="12" cy="11" r="2.2" />
    </svg>
  );
}

function SwapIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4v16" />
      <path d="M3 8l4-4 4 4" />
      <path d="M17 20V4" />
      <path d="M13 16l4 4 4-4" />
    </svg>
  );
}

function ClockMicroIcon({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/**
 * HSL-style proportional timeline bar.
 * Segments scale proportionally by leg.durationMin / totalDurationMin.
 * Displays ONLY mode icons + short route codes (never "Bus"/"Tram"/"Train"/"Walk").
 */
function ProportionalTimelineBar({ itinerary }: { itinerary: JourneyItinerary }) {
  const visibleLegs = itinerary.legs.filter(
    (leg) => !(leg.mode === 'walk' && (leg.waitMin ?? 0) > 0),
  );
  const totalMin = Math.max(
    1,
    visibleLegs.reduce((sum, l) => sum + Math.max(1, l.durationMin ?? 1), 0),
  );

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        height: 30,
        gap: 4,
      }}
      role="img"
      aria-label={`Timeline ${itinerary.durationMin} minutes`}
    >
      {visibleLegs.map((leg, idx) => {
        const mins = Math.max(1, leg.durationMin ?? 1);
        const share = mins / totalMin;
        const isWalk = leg.mode === 'walk';

        if (isWalk) {
          return (
            <div
              key={idx}
              title={`Walk · ${mins} min`}
              style={{
                flex: `${mins} 1 0%`,
                minWidth: 32,
                height: 26,
                borderRadius: 8,
                border: '1px dashed rgba(148, 163, 184, 0.6)',
                background: 'rgba(100, 116, 139, 0.18)',
                color: 'var(--text-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                fontSize: 11.5,
                fontWeight: 650,
                overflow: 'hidden',
                whiteSpace: 'nowrap',
              }}
            >
              <ModeGlyph mode="walk" size={13} />
              {share >= 0.15 ? <span>{mins}</span> : null}
            </div>
          );
        }

        const code = shortRouteCode(leg);
        return (
          <div
            key={idx}
            title={`${code} · ${mins} min`}
            style={{
              flex: `${mins} 1 0%`,
              minWidth: Math.max(46, code.length * 8 + 26),
              height: 28,
              borderRadius: 8,
              background: leg.color,
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              padding: '0 8px',
              fontSize: 13,
              fontWeight: 750,
              letterSpacing: '0.01em',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
            }}
          >
            <ModeGlyph mode={leg.mode} size={14} />
            <span>{code}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * HSL-inspired Journey Planner drawer with Choose-on-Map picking,
 * proportional icon-only timeline bars, and crisp vertical stepper details.
 */
export function JourneyPlannerDrawer({
  open,
  apiBase,
  regionId,
  cityCenter,
  anchorRightPx = 20,
  pickingField,
  pickedCoord,
  externalEndpoint,
  onStartPick,
  onCancelPick,
  onUpdatePins,
  onClose,
  onSelectItinerary,
}: JourneyPlannerDrawerProps) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 768px)');
    const apply = () => setIsMobile(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [fromPlace, setFromPlace] = useState<JourneyPlace | null>(null);
  const [toPlace, setToPlace] = useState<JourneyPlace | null>(null);
  const [fromResults, setFromResults] = useState<JourneyPlace[]>([]);
  const [toResults, setToResults] = useState<JourneyPlace[]>([]);
  const [activeField, setActiveField] = useState<'from' | 'to' | null>(null);
  const [itineraries, setItineraries] = useState<JourneyItinerary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [locating, setLocating] = useState(false);
  const [isSwapping, setIsSwapping] = useState(false);
  const [swapAngle, setSwapAngle] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fromTimerRef = useRef<number | null>(null);
  const toTimerRef = useRef<number | null>(null);
  const swapTimerRef = useRef<number | null>(null);
  const handledPickSeqRef = useRef<number>(-1);
  const handledExternalSeqRef = useRef<number>(-1);

  // Apply Set as From / Set as To sent from StationInspectorSheet
  useEffect(() => {
    if (!externalEndpoint || externalEndpoint.seq === handledExternalSeqRef.current) return;
    handledExternalSeqRef.current = externalEndpoint.seq;
    const place: JourneyPlace = {
      name: externalEndpoint.name,
      lat: externalEndpoint.lat,
      lon: externalEndpoint.lon,
    };
    if (externalEndpoint.field === 'origin') {
      setFromPlace(place);
      setFromQuery(place.name);
      setFromResults([]);
    } else {
      setToPlace(place);
      setToQuery(place.name);
      setToResults([]);
    }
    setActiveField(null);
    setError(null);
  }, [externalEndpoint]);

  useEffect(() => {
    return () => {
      if (fromTimerRef.current !== null) window.clearTimeout(fromTimerRef.current);
      if (toTimerRef.current !== null) window.clearTimeout(toTimerRef.current);
      if (swapTimerRef.current !== null) window.clearTimeout(swapTimerRef.current);
    };
  }, []);

  // Reset local state & clear route whenever drawer closes (via X or top Route button)
  const resetAllState = useCallback(() => {
    setFromQuery('');
    setToQuery('');
    setFromPlace(null);
    setToPlace(null);
    setFromResults([]);
    setToResults([]);
    setActiveField(null);
    setItineraries([]);
    setActiveId(null);
    setError(null);
    handledPickSeqRef.current = -1;
  }, []);

  useEffect(() => {
    if (!open) {
      resetAllState();
    }
  }, [open, resetAllState]);

  // Sync standalone map pins whenever origin/destination places change (only while open)
  useEffect(() => {
    if (!open) return;
    onUpdatePins({
      origin: fromPlace ? { lat: fromPlace.lat, lon: fromPlace.lon } : null,
      destination: toPlace ? { lat: toPlace.lat, lon: toPlace.lon } : null,
    });
  }, [open, fromPlace, toPlace, onUpdatePins]);

  // Handle a coordinate clicked on the map during Choose-on-Map mode
  useEffect(() => {
    if (!pickedCoord || pickedCoord.seq === handledPickSeqRef.current) return;
    handledPickSeqRef.current = pickedCoord.seq;
    const { field, lat, lon } = pickedCoord;

    const provisional: JourneyPlace = {
      name: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      lat,
      lon,
    };
    if (field === 'origin') {
      setFromPlace(provisional);
      setFromQuery(provisional.name);
      setFromResults([]);
    } else {
      setToPlace(provisional);
      setToQuery(provisional.name);
      setToResults([]);
    }
    setActiveField(null);
    setError(null);

    void reverseGeocode(lat, lon).then((resolved) => {
      if (field === 'origin') {
        setFromPlace(resolved);
        setFromQuery(resolved.name);
      } else {
        setToPlace(resolved);
        setToQuery(resolved.name);
      }
    });
  }, [pickedCoord]);

  const scheduleGeocode = useCallback(
    (query: string, target: 'from' | 'to') => {
      const ref = target === 'from' ? fromTimerRef : toTimerRef;
      if (ref.current !== null) window.clearTimeout(ref.current);
      if (query.trim().length < 2) {
        if (target === 'from') setFromResults([]);
        else setToResults([]);
        return;
      }
      ref.current = window.setTimeout(() => {
        void searchPlaces(query, cityCenter).then((rows) => {
          if (target === 'from') setFromResults(rows);
          else setToResults(rows);
        });
      }, 240);
    },
    [cityCenter],
  );

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const place: JourneyPlace = {
          name: 'My Location',
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        };
        setFromPlace(place);
        setFromQuery(place.name);
        setFromResults([]);
        setActiveField(null);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setError('Location permission denied.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const handleSwap = () => {
    if (isSwapping) return;
    const nextFromQuery = toQuery;
    const nextToQuery = fromQuery;
    const nextFromPlace = toPlace;
    const nextToPlace = fromPlace;
    const hadRoutes = itineraries.length > 0;

    setIsSwapping(true);
    setSwapAngle((a) => a + 180);
    setFromResults([]);
    setToResults([]);
    setActiveField(null);

    if (swapTimerRef.current !== null) window.clearTimeout(swapTimerRef.current);
    swapTimerRef.current = window.setTimeout(() => {
      setFromQuery(nextFromQuery);
      setToQuery(nextToQuery);
      setFromPlace(nextFromPlace);
      setToPlace(nextToPlace);
      setIsSwapping(false);

      // Update blue (origin) & red (destination) map pins immediately
      onUpdatePins({
        origin: nextFromPlace ? { lat: nextFromPlace.lat, lon: nextFromPlace.lon } : null,
        destination: nextToPlace ? { lat: nextToPlace.lat, lon: nextToPlace.lon } : null,
      });

      // Keep Route Mode active while re-planning so live vehicle dots never flash back on
      if (hadRoutes) {
        if (nextFromPlace && nextToPlace) {
          void handlePlan(nextFromPlace, nextToPlace);
        } else {
          onSelectItinerary(null, false);
          setItineraries([]);
          setActiveId(null);
        }
      }
      swapTimerRef.current = null;
    }, 230);
  };

  const handlePlan = async (
    overrideFrom?: JourneyPlace | null,
    overrideTo?: JourneyPlace | null,
  ) => {
    setPlanning(true);
    setError(null);
    setActiveField(null);
    if (pickingField) onCancelPick();

    try {
      let resolvedFrom = overrideFrom !== undefined ? overrideFrom : fromPlace;
      let resolvedTo = overrideTo !== undefined ? overrideTo : toPlace;

      if (!resolvedFrom && fromQuery.trim().length >= 2) {
        const hits = await searchPlaces(fromQuery, cityCenter);
        if (hits[0]) {
          resolvedFrom = hits[0];
          setFromPlace(hits[0]);
          setFromQuery(hits[0].name);
        }
      }
      if (!resolvedTo && toQuery.trim().length >= 2) {
        const hits = await searchPlaces(toQuery, cityCenter);
        if (hits[0]) {
          resolvedTo = hits[0];
          setToPlace(hits[0]);
          setToQuery(hits[0].name);
        }
      }

      if (!resolvedFrom || !resolvedTo) {
        setError('Enter or pick both an origin and a destination.');
        return;
      }

      // Query real multi-modal transit routing via backend (Digitransit OTP2 GraphQL)
      const planUrl =
        `${apiBase}/api/v1/plan` +
        `?fromLat=${encodeURIComponent(resolvedFrom.lat)}` +
        `&fromLon=${encodeURIComponent(resolvedFrom.lon)}` +
        `&toLat=${encodeURIComponent(resolvedTo.lat)}` +
        `&toLon=${encodeURIComponent(resolvedTo.lon)}` +
        `&regionId=${encodeURIComponent(regionId)}` +
        `&numItineraries=5`;

      interface BackendPlanResponse {
        source?: string;
        note?: string | null;
        itineraries?: Array<{
          id: string;
          durationMin: number;
          distanceKm: number;
          walkMeters: number;
          walkMin: number;
          transfers: number;
          startTimeMs: number;
          endTimeMs: number;
          legs: Array<{
            mode: 'walk' | TransportMode;
            routeLabel?: string;
            color: string;
            geometry: Array<[number, number]>;
            fromName: string;
            toName: string;
            durationMin: number;
            distanceMeters: number;
            startTimeMs: number;
            endTimeMs: number;
            waitMin?: number;
            intermediateStopCount?: number;
          }>;
        }>;
      }

      let backendResp: BackendPlanResponse = {};
      try {
        const res = await fetch(planUrl);
        if (res.ok) {
          backendResp = (await res.json()) as BackendPlanResponse;
        }
      } catch {
        setError('Unable to reach routing server. Check that the backend is running.');
        return;
      }

      const rawItins = backendResp.itineraries ?? [];
      if (rawItins.length === 0) {
        setItineraries([]);
        setActiveId(null);
        onSelectItinerary(null, false);
        setError(
          backendResp.note ??
            'No real transit routes found between these two locations.',
        );
        return;
      }

      const built: JourneyItinerary[] = rawItins.map((it, idx) => {
        const firstTransit = it.legs.find((l) => l.mode !== 'walk');
        return {
          id: it.id,
          label: idx === 0 ? 'Fastest' : `Option ${idx + 1}`,
          durationMin: it.durationMin,
          distanceKm: it.distanceKm,
          walkMeters: it.walkMeters,
          walkMin: it.walkMin,
          transfers: it.transfers,
          departTime: formatClock(new Date(it.startTimeMs)),
          arriveTime: formatClock(new Date(it.endTimeMs)),
          firstTransitDepartTime: firstTransit
            ? formatClock(new Date(firstTransit.startTimeMs))
            : formatClock(new Date(it.startTimeMs)),
          firstTransitStop: firstTransit?.fromName ?? '',
          legs: it.legs.map((leg) => {
            const code = (leg.routeLabel ?? '').trim();
            const isTrunkBus =
              leg.mode === 'bus' && HSL_TRUNK_BUS_ROUTES.has(code);
            return {
              ...leg,
              color: isTrunkBus ? '#FF6319' : leg.color || MODE_COLORS[leg.mode],
            };
          }),
        };
      });

      setItineraries(built);
      setActiveId(built[0]!.id);
      onSelectItinerary(built[0]!.legs, true);
    } finally {
      setPlanning(false);
    }
  };

  const handleClearRoute = () => {
    setFromQuery('');
    setToQuery('');
    setFromPlace(null);
    setToPlace(null);
    setFromResults([]);
    setToResults([]);
    setActiveField(null);
    setItineraries([]);
    setActiveId(null);
    setError(null);
    if (pickingField) onCancelPick();
    onUpdatePins({ origin: null, destination: null });
    onSelectItinerary(null, false);
  };

  const iconBtnStyle = (active = false): React.CSSProperties => ({
    width: 32,
    height: 32,
    borderRadius: 10,
    border: `1px solid ${active ? '#3B82F6' : 'var(--hairline)'}`,
    background: active ? 'rgba(59, 130, 246, 0.22)' : 'var(--surface-card)',
    color: active ? '#60A5FA' : 'var(--text-secondary)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
    transition: 'background 140ms ease, border-color 140ms ease, color 140ms ease',
  });

  const inputStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    fontFamily: 'inherit',
    fontSize: 15,
    fontWeight: 550,
    color: 'var(--text-primary)',
    padding: '0 4px',
  };

  const renderSuggestions = (rows: JourneyPlace[], target: 'from' | 'to') => {
    if (rows.length === 0 || activeField !== target) return null;
    return (
      <div
        style={{
          marginTop: 4,
          borderRadius: 12,
          background: 'var(--surface-card)',
          border: '1px solid var(--hairline)',
          boxShadow: '0 12px 28px rgba(0, 0, 0, 0.28)',
          overflow: 'hidden',
        }}
      >
        {rows.map((p, idx) => (
          <button
            key={`${p.lat},${p.lon},${idx}`}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              if (target === 'from') {
                setFromPlace(p);
                setFromQuery(p.name);
                setFromResults([]);
              } else {
                setToPlace(p);
                setToQuery(p.name);
                setToResults([]);
              }
              setActiveField(null);
            }}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '8px 12px',
              border: 'none',
              borderBottom: idx < rows.length - 1 ? '1px solid var(--hairline)' : 'none',
              background: 'transparent',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600 }}>{p.name}</span>
            {p.subtitle ? (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.subtitle}</span>
            ) : null}
          </button>
        ))}
      </div>
    );
  };

  if (!open) return null;

  return (
    <>
      {/* Floating Choose-on-Map hint pill */}
      {pickingField ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: 84,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 45,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 10px 8px 14px',
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.9)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(96, 165, 250, 0.5)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
            color: '#F8FAFC',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: pickingField === 'origin' ? '#3B82F6' : '#EF4444',
              boxShadow:
                pickingField === 'origin'
                  ? '0 0 0 3px rgba(59,130,246,0.3)'
                  : '0 0 0 3px rgba(239,68,68,0.3)',
            }}
          />
          <span>
            Click map to set {pickingField === 'origin' ? 'origin' : 'destination'}
          </span>
          <button
            type="button"
            onClick={onCancelPick}
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.1)',
              color: '#F8FAFC',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </div>
      ) : null}

      <section
        className="journey-planner-drawer"
        aria-label="Journey Planner"
        style={
          isMobile && !pickingField
            ? {
                position: 'fixed',
                inset: 0,
                zIndex: 60,
                width: '100vw',
                height: '100dvh',
                overflowY: 'auto',
                background: 'var(--surface-card)',
                backdropFilter: 'blur(26px)',
                WebkitBackdropFilter: 'blur(26px)',
                border: 'none',
                borderRadius: 0,
                padding: '18px 16px 32px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                color: 'var(--text-primary)',
              }
            : {
                position: 'fixed',
                top: 126,
                right: anchorRightPx,
                zIndex: 35,
                width: 432,
                maxWidth: 'calc(100vw - 24px)',
                maxHeight: 'calc(100dvh - 150px)',
                overflowY: 'auto',
                background: 'var(--surface-card)',
                backdropFilter: 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
                border: '1px solid var(--hairline)',
                borderRadius: 24,
                boxShadow: 'var(--shadow-card)',
                padding: 18,
                display: isMobile && pickingField ? 'none' : 'flex',
                flexDirection: 'column',
                gap: 14,
                color: 'var(--text-primary)',
              }
        }
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="eyebrow" style={{ fontSize: 12.5 }}>
            <span className="eyebrow-dot" style={{ background: '#3B82F6' }} />
            Journey Planner
          </span>
          <button
            type="button"
            className="inspector-close-btn"
            style={{ width: 32, height: 32 }}
            aria-label="Close journey planner"
            onClick={() => {
              resetAllState();
              onClose();
            }}
          >
            <CloseIcon size={14} />
          </button>
        </div>

        {/* Grouped A -> B Input Card with Vertical Connector */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              borderRadius: 16,
              background: 'var(--surface-subtle)',
              border: '1px solid var(--hairline)',
              padding: '6px 8px 6px 12px',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative',
            }}
          >
            {/* Vertical connector line between Origin dot and Destination dot */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 16,
                top: 28,
                bottom: 28,
                width: 1.5,
                background: 'linear-gradient(to bottom, rgba(59,130,246,0.55), rgba(239,68,68,0.55))',
              }}
            />

            {/* Origin Row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 40,
                transform: isSwapping ? 'translateY(47px)' : 'translateY(0)',
                opacity: isSwapping ? 0.45 : 1,
                transition: isSwapping
                  ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
                  : 'none',
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: '#3B82F6',
                  flexShrink: 0,
                  boxShadow: '0 0 0 3px rgba(59,130,246,0.2)',
                  zIndex: 1,
                }}
              />
              <input
                type="text"
                style={inputStyle}
                placeholder="From address or stop…"
                value={fromQuery}
                onFocus={() => setActiveField('from')}
                onBlur={() =>
                  window.setTimeout(() => setActiveField((f) => (f === 'from' ? null : f)), 150)
                }
                onChange={(e) => {
                  const v = e.target.value;
                  setFromQuery(v);
                  setFromPlace(null);
                  scheduleGeocode(v, 'from');
                }}
              />
              <button
                type="button"
                style={iconBtnStyle(pickingField === 'origin')}
                title="Choose origin on map"
                aria-label="Choose origin on map"
                onClick={() =>
                  pickingField === 'origin' ? onCancelPick() : onStartPick('origin')
                }
              >
                <MapPinPickIcon size={13} />
              </button>
              <button
                type="button"
                style={{
                  ...iconBtnStyle(locating),
                  color: locating ? '#60A5FA' : 'var(--text-secondary)',
                }}
                title="Use my current location"
                aria-label="Use my current location"
                onClick={handleUseMyLocation}
              >
                <RecenterIcon size={13} />
              </button>
            </div>
            {renderSuggestions(fromResults, 'from')}

            <div style={{ height: 1, background: 'var(--hairline)', margin: '3px 0 3px 22px' }} />

            {/* Destination Row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 40,
                transform: isSwapping ? 'translateY(-47px)' : 'translateY(0)',
                opacity: isSwapping ? 0.45 : 1,
                transition: isSwapping
                  ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
                  : 'none',
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: '#EF4444',
                  flexShrink: 0,
                  boxShadow: '0 0 0 3px rgba(239,68,68,0.2)',
                  zIndex: 1,
                }}
              />
              <input
                type="text"
                style={inputStyle}
                placeholder="To address or stop…"
                value={toQuery}
                onFocus={() => setActiveField('to')}
                onBlur={() =>
                  window.setTimeout(() => setActiveField((f) => (f === 'to' ? null : f)), 150)
                }
                onChange={(e) => {
                  const v = e.target.value;
                  setToQuery(v);
                  setToPlace(null);
                  scheduleGeocode(v, 'to');
                }}
              />
              <button
                type="button"
                style={iconBtnStyle(pickingField === 'destination')}
                title="Choose destination on map"
                aria-label="Choose destination on map"
                onClick={() =>
                  pickingField === 'destination' ? onCancelPick() : onStartPick('destination')
                }
              >
                <MapPinPickIcon size={13} />
              </button>
              {toQuery ? (
                <button
                  type="button"
                  style={iconBtnStyle(false)}
                  aria-label="Clear destination"
                  onClick={() => {
                    setToQuery('');
                    setToPlace(null);
                    setToResults([]);
                  }}
                >
                  <CloseIcon size={11} />
                </button>
              ) : null}
            </div>
            {renderSuggestions(toResults, 'to')}
          </div>

          <button
            type="button"
            style={{
              ...iconBtnStyle(false),
              width: 34,
              height: 34,
              borderRadius: '50%',
              transform: `rotate(${swapAngle}deg)`,
              transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), background 140ms ease',
            }}
            title="Swap origin and destination"
            aria-label="Swap origin and destination"
            onClick={handleSwap}
          >
            <SwapIcon size={15} />
          </button>
        </div>

        {error ? (
          <div style={{ fontSize: 12, color: '#f97316', padding: '0 2px' }}>{error}</div>
        ) : null}

        {/* Balanced CTA Row */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            disabled={planning}
            onClick={() => void handlePlan()}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 13,
              border: '1px solid rgba(96, 165, 250, 0.35)',
              background: 'linear-gradient(135deg, #2563EB, #1D4ED8)',
              color: '#FFFFFF',
              fontFamily: 'inherit',
              fontSize: 15,
              fontWeight: 700,
              cursor: planning ? 'wait' : 'pointer',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.28)',
              opacity: planning ? 0.78 : 1,
            }}
          >
            {planning ? 'Finding route…' : 'Find Route'}
          </button>
          {itineraries.length > 0 || fromPlace || toPlace ? (
            <button
              type="button"
              onClick={handleClearRoute}
              style={{
                height: 44,
                padding: '0 16px',
                borderRadius: 13,
                border: '1px solid var(--hairline)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-secondary)',
                fontFamily: 'inherit',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          ) : null}
        </div>

        {/* Itinerary Cards */}
        {itineraries.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {itineraries.map((it) => {
              const active = it.id === activeId;
              const startBase = new Date();
              let runningMin = 0;

              return (
                <div
                  key={it.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setActiveId(it.id);
                    onSelectItinerary(it.legs, true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveId(it.id);
                      onSelectItinerary(it.legs, true);
                    }
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '12px 13px',
                    borderRadius: 16,
                    border: `1.5px solid ${active ? '#3B82F6' : 'var(--hairline)'}`,
                    background: active ? 'rgba(59, 130, 246, 0.1)' : 'var(--surface-subtle)',
                    boxShadow: active ? '0 6px 20px rgba(37, 99, 235, 0.16)' : 'none',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 9,
                    transition: 'border-color 140ms ease, background 140ms ease, box-shadow 140ms ease',
                  }}
                >
                  {/* Top Row: Duration + Time Range | Transfers + Distance */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <span style={{ fontWeight: 750, fontSize: 18, letterSpacing: '-0.02em' }}>
                        {it.durationMin} min
                      </span>
                      <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 550 }}>
                        {it.departTime} → {it.arriveTime}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 650,
                          padding: '2.5px 8px',
                          borderRadius: 999,
                          background: 'var(--surface-card)',
                          border: '1px solid var(--hairline)',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {it.transfers === 0 ? 'Direct' : `${it.transfers} transfer`}
                      </span>
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 550 }}>
                        {it.distanceKm} km
                      </span>
                    </div>
                  </div>

                  {/* Middle Row: HSL-Style Proportional Timeline Bar */}
                  <ProportionalTimelineBar itinerary={it} />

                  {/* Bottom Micro-Meta Row */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12.5,
                      color: 'var(--text-muted)',
                      fontWeight: 550,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                      <ModeGlyph mode="walk" size={13} />
                      {formatWalkDistance(it.walkMeters)} · {it.walkMin} min
                    </span>
                    {it.firstTransitStop ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <ClockMicroIcon size={12} />
                        {it.firstTransitDepartTime} · {it.firstTransitStop}
                      </span>
                    ) : null}
                  </div>

                  {/* Expanded Vertical Stepper Timeline */}
                  {active ? (
                    <div
                      style={{
                        marginTop: 2,
                        paddingTop: 10,
                        borderTop: '1px solid var(--hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0,
                      }}
                    >
                      {it.legs.map((leg, idx) => {
                        const mins = leg.durationMin ?? 1;
                        const meters = leg.distanceMeters ?? 100;
                        const isTransferWalk = leg.mode === 'walk' && (leg.waitMin ?? 0) > 0;
                        const stepStart = leg.startTimeMs
                          ? formatClock(new Date(leg.startTimeMs))
                          : addMinutes(startBase, runningMin);
                        const stepEnd = leg.endTimeMs
                          ? formatClock(new Date(leg.endTimeMs))
                          : addMinutes(startBase, runningMin + mins);
                        runningMin += mins + (leg.waitMin ?? 0);
                        const isLast = idx === it.legs.length - 1;

                        if (isTransferWalk) {
                          return (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '6px 0 6px 18px',
                                marginLeft: 5,
                                borderLeft: '2px dotted rgba(148, 163, 184, 0.45)',
                              }}
                            >
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  padding: '3px 9px',
                                  borderRadius: 999,
                                  background: 'rgba(100, 116, 139, 0.16)',
                                  color: 'var(--text-secondary)',
                                  fontSize: 11,
                                  fontWeight: 600,
                                }}
                              >
                                <ClockMicroIcon size={11} />
                                Transfer {mins} min · Wait {leg.waitMin} min
                              </span>
                            </div>
                          );
                        }

                        if (leg.mode === 'walk') {
                          return (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                gap: 10,
                                paddingBottom: isLast ? 0 : 10,
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 12, flexShrink: 0 }}>
                                <span
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: '50%',
                                    background: MODE_COLORS.walk,
                                    marginTop: 4,
                                  }}
                                />
                                {!isLast ? (
                                  <span
                                    style={{
                                      flex: 1,
                                      width: 2,
                                      marginTop: 3,
                                      borderLeft: '2px dotted rgba(148, 163, 184, 0.5)',
                                    }}
                                  />
                                ) : null}
                              </div>
                              <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13.5, fontWeight: 650 }}>
                                    <ModeGlyph mode="walk" size={13} />
                                    {mins} min · {formatWalkDistance(meters)}
                                  </span>
                                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                    {leg.fromName} → {leg.toName}
                                  </span>
                                </div>
                                <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap', marginTop: 2 }}>
                                  {stepStart}
                                </span>
                              </div>
                            </div>
                          );
                        }

                        const code = shortRouteCode(leg);
                        return (
                          <div
                            key={idx}
                            style={{
                              display: 'flex',
                              gap: 10,
                              paddingBottom: isLast ? 0 : 10,
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 12, flexShrink: 0 }}>
                              <span
                                style={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: '50%',
                                  background: leg.color,
                                  border: '2px solid rgba(255,255,255,0.85)',
                                  marginTop: 3,
                                  flexShrink: 0,
                                }}
                              />
                              {!isLast ? (
                                <span
                                  style={{
                                    flex: 1,
                                    width: 3,
                                    marginTop: 2,
                                    borderRadius: 2,
                                    background: leg.color,
                                    opacity: 0.8,
                                  }}
                                />
                              ) : null}
                            </div>
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '2.5px 8px',
                                      borderRadius: 7,
                                      background: leg.color,
                                      color: '#FFFFFF',
                                      fontSize: 12.5,
                                      fontWeight: 750,
                                    }}
                                  >
                                    <ModeGlyph mode={leg.mode} size={13} />
                                    {code}
                                  </span>
                                  <span style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text-primary)' }}>
                                    {stepStart} · {leg.fromName}
                                  </span>
                                </div>
                                <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                  {stepEnd} · {leg.toName} · {formatWalkDistance(meters)}
                                  {leg.intermediateStopCount
                                    ? ` · ${leg.intermediateStopCount} stop${leg.intermediateStopCount > 1 ? 's' : ''}`
                                    : ''}
                                </span>
                              </div>
                              <span style={{ fontSize: 13, fontWeight: 750, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                {mins} min
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </section>
    </>
  );
}
