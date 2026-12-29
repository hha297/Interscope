'use client';

import { useEffect, useRef, useState } from 'react';
import type { TransportMode } from '@interscope/shared-types';
import { CloseIcon, ModeIcon } from './TransitIcons';

export interface ClickedStop {
  stopId?: string;
  name?: string;
  code?: string;
  lat: number;
  lon: number;
}

interface StopDepartureItem {
  routeLabel: string;
  mode: TransportMode;
  color: string;
  headsign: string;
  scheduledTimeMs: number;
  realtimeTimeMs: number;
  delaySeconds: number;
  isRealtime: boolean;
  etaMin: number;
}

interface StopDeparturesResponse {
  stop: {
    id: string;
    name: string;
    code: string | null;
    lat: number;
    lon: number;
  } | null;
  departures: StopDepartureItem[];
  source: 'digitransit' | 'unavailable';
  note: string | null;
}

interface StationInspectorSheetProps {
  stop: ClickedStop | null;
  anchorPos?: { x: number; y: number; visible: boolean } | null;
  apiBase: string;
  regionId: string;
  onClose: () => void;
  onSetAsFrom: (place: { name: string; lat: number; lon: number }) => void;
  onSetAsTo: (place: { name: string; lat: number; lon: number }) => void;
  onSelectDeparture?: (dep: { routeLabel: string; mode: TransportMode; lat: number; lon: number }) => void;
}

const CACHE_TTL_MS = 15_000;
const departuresCache = new Map<string, { ts: number; data: StopDeparturesResponse }>();

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDelay(sec: number): string {
  if (Math.abs(sec) < 30) return 'On time';
  const min = Math.round(sec / 60);
  return min > 0 ? `+${min}m` : `${min}m`;
}

export function StationInspectorSheet({
  stop,
  anchorPos,
  apiBase,
  regionId,
  onClose,
  onSetAsFrom,
  onSetAsTo,
  onSelectDeparture,
}: StationInspectorSheetProps) {
  const [data, setData] = useState<StopDeparturesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDesktop, setIsDesktop] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!stop) {
      abortRef.current?.abort();
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    const cacheKey = `${regionId}:${stop.stopId ?? `${stop.lat.toFixed(4)},${stop.lon.toFixed(4)}`}`;
    const cached = departuresCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      setData(cached.data);
      setError(null);
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    const url =
      `${apiBase}/api/v1/stops/departures` +
      `?lat=${encodeURIComponent(stop.lat)}` +
      `&lon=${encodeURIComponent(stop.lon)}` +
      `&regionId=${encodeURIComponent(regionId)}` +
      (stop.stopId ? `&stopId=${encodeURIComponent(stop.stopId)}` : '') +
      (stop.name ? `&name=${encodeURIComponent(stop.name)}` : '') +
      `&count=14`;

    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as StopDeparturesResponse;
      })
      .then((json) => {
        if (controller.signal.aborted) return;
        departuresCache.set(cacheKey, { ts: Date.now(), data: json });
        setData(json);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load departures.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [stop, apiBase, regionId]);

  if (!stop) return null;

  const resolvedName = data?.stop?.name ?? stop.name ?? 'Transit Stop';
  const resolvedCode = data?.stop?.code ?? stop.code ?? null;
  const resolvedLat = data?.stop?.lat ?? stop.lat;
  const resolvedLon = data?.stop?.lon ?? stop.lon;
  const departures = data?.departures ?? [];

  // Dynamic anchored positioning next to the selected stop on desktop
  const cardW = 348;
  const estCardH = Math.min(460, Math.max(260, 170 + departures.length * 52));
  const gap = 28;
  let desktopStyle: React.CSSProperties | undefined;
  let arrowSide: 'left' | 'right' | null = null;
  let arrowTop = 64;

  if (isDesktop && anchorPos && anchorPos.visible && typeof window !== 'undefined') {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fitsRight = anchorPos.x + gap + cardW <= vw - 20;
    const left = fitsRight
      ? anchorPos.x + gap
      : Math.max(16, anchorPos.x - gap - cardW);
    arrowSide = fitsRight ? 'left' : 'right';

    const idealTop = anchorPos.y - 78;
    const top = Math.max(96, Math.min(vh - estCardH - 20, idealTop));
    arrowTop = Math.max(28, Math.min(estCardH - 36, anchorPos.y - top - 7));

    desktopStyle = {
      position: 'fixed',
      left,
      top,
      bottom: 'auto',
      width: cardW,
      maxHeight: Math.min(460, vh - top - 20),
    };
  }

  return (
    <aside
      role="dialog"
      aria-label={`Station ${resolvedName}`}
      style={desktopStyle}
      className="fixed z-35 left-4 bottom-4 w-[348px] max-w-[calc(100vw-32px)] max-h-[min(58dvh,460px)] flex flex-col rounded-2xl border-2 border-[#3B82F6]/65 bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[0_18px_44px_-12px_rgba(37,99,235,0.28),var(--shadow-card)] backdrop-blur-xl max-md:left-0 max-md:right-0 max-md:bottom-0 max-md:w-full max-md:max-w-full max-md:rounded-b-none"
    >
      {/* Pointer arrow aimed at the selected stop */}
      {arrowSide ? (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: arrowTop,
            [arrowSide]: -8,
            width: 14,
            height: 14,
            background: 'var(--surface-card)',
            borderLeft: arrowSide === 'left' ? '2px solid rgba(59,130,246,0.65)' : 'none',
            borderBottom: arrowSide === 'left' ? '2px solid rgba(59,130,246,0.65)' : 'none',
            borderRight: arrowSide === 'right' ? '2px solid rgba(59,130,246,0.65)' : 'none',
            borderTop: arrowSide === 'right' ? '2px solid rgba(59,130,246,0.65)' : 'none',
            transform: 'rotate(45deg)',
            zIndex: 1,
          }}
        />
      ) : null}

      {/* Header */}
      <div className="px-4 pt-3.5 pb-3 border-b border-[var(--hairline)] flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6] ring-4 ring-[#3B82F6]/20 shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[#60A5FA]">
              Selected Stop
            </span>
            {resolvedCode ? (
              <span className="px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--hairline)] text-[10.5px] font-bold text-[var(--text-secondary)]">
                {resolvedCode}
              </span>
            ) : null}
          </div>
          <h3 className="m-0 text-[18px] font-bold leading-tight truncate text-[var(--text-primary)]">
            {resolvedName}
          </h3>
        </div>
        <button
          type="button"
          aria-label="Close station sheet"
          onClick={onClose}
          className="w-8 h-8 rounded-full border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] inline-flex items-center justify-center shrink-0 cursor-pointer hover:text-[var(--text-primary)]"
        >
          <CloseIcon size={13} />
        </button>
      </div>

      {/* Quick Journey Planner Actions */}
      <div className="px-4 py-2.5 border-b border-[var(--hairline)] flex items-center gap-2">
        <button
          type="button"
          onClick={() => onSetAsFrom({ name: resolvedName, lat: resolvedLat, lon: resolvedLon })}
          className="flex-1 h-9 rounded-xl border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--text-primary)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#3B82F6]/60 hover:bg-[#3B82F6]/10 transition-colors"
        >
          <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
          Start here
        </button>
        <button
          type="button"
          onClick={() => onSetAsTo({ name: resolvedName, lat: resolvedLat, lon: resolvedLon })}
          className="flex-1 h-9 rounded-xl border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--text-primary)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#EF4444]/60 hover:bg-[#EF4444]/10 transition-colors"
        >
          <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
          Destination
        </button>
      </div>

      {/* Departures List */}
      <div className="flex-1 overflow-y-auto px-3 py-2.5 flex flex-col gap-1.5 [scrollbar-width:thin]">
        {loading ? (
          <div className="py-6 text-center text-[13px] text-[var(--text-muted)]">
            Loading upcoming departures…
          </div>
        ) : error ? (
          <div className="py-5 px-3 text-center text-[13px] text-amber-500">
            Could not load departures ({error}).
          </div>
        ) : departures.length === 0 ? (
          <div className="py-5 px-3 text-center text-[13px] text-[var(--text-muted)]">
            {data?.note ?? 'No upcoming departures found for this stop.'}
          </div>
        ) : (
          departures.map((dep, idx) => (
            <button
              key={`${dep.routeLabel}-${dep.realtimeTimeMs}-${idx}`}
              type="button"
              onClick={() =>
                onSelectDeparture?.({
                  routeLabel: dep.routeLabel,
                  mode: dep.mode,
                  lat: resolvedLat,
                  lon: resolvedLon,
                })
              }
              title={`Locate live ${dep.routeLabel}`}
              className="w-full text-left flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--hairline)]/60 cursor-pointer hover:border-[#3B82F6]/55 hover:bg-[#3B82F6]/10 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  style={{ backgroundColor: dep.color }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white text-[12px] font-bold shrink-0"
                >
                  <ModeIcon mode={dep.mode} size={12} />
                  <span>{dep.routeLabel}</span>
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold truncate text-[var(--text-primary)]">
                    {dep.headsign || 'Service'}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span className={dep.isRealtime ? 'text-emerald-500 font-semibold' : ''}>
                      {dep.isRealtime ? 'Live' : 'Scheduled'}
                    </span>
                    {dep.isRealtime ? (
                      <>
                        <span>·</span>
                        <span className={dep.delaySeconds > 60 ? 'text-amber-500 font-semibold' : ''}>
                          {formatDelay(dep.delaySeconds)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[13.5px] font-bold tabular-nums text-[var(--text-primary)]">
                  {dep.etaMin <= 0 ? 'Now' : `${dep.etaMin} min`}
                </div>
                <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                  {formatClock(dep.realtimeTimeMs)}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
