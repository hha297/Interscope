import {
  haversineDistanceMeters,
  type RouteStop,
  type UnifiedVehicle,
  type VehicleRouteDetail,
} from '@interscope/shared-types';
import { fetchJson } from '@interscope/adapter-core';
import type { AppConfig } from './config.js';

const MODE_COLORS: Record<string, string> = {
  bus: '#007AC9',
  tram: '#008151',
  metro: '#CA4000',
  train: '#00873E',
  ferry: '#007A99',
};

const HSL_TRUNK_BUS_ROUTES = new Set([
  '20', '30', '40',
  '200', '300', '400',
  '500', '510', '520', '530', '550', '560', '570',
  '600',
]);

interface CacheEntry {
  expiresAt: number;
  value: VehicleRouteDetail;
}

/**
 * Mark passed / current / upcoming stops using nearest-stop projection against the
 * vehicle's live coordinate when explicit timetable timestamps are unavailable.
 */
function annotateStopProgress(
  stops: RouteStop[],
  vehicle: UnifiedVehicle,
  hasExplicitStatus: boolean,
): { stops: RouteStop[]; currentStopName: string | null; nextStopName: string | null } {
  if (stops.length === 0) {
    return { stops, currentStopName: null, nextStopName: null };
  }

  if (hasExplicitStatus) {
    const currentIdx = stops.findIndex((s) => s.status === 'current');
    if (currentIdx >= 0) {
      return {
        stops,
        currentStopName: stops[currentIdx]?.name ?? null,
        nextStopName: stops[currentIdx + 1]?.name ?? null,
      };
    }
    const nextIdx = stops.findIndex((s) => s.status === 'upcoming');
    const prevIdx = nextIdx > 0 ? nextIdx - 1 : -1;
    return {
      stops,
      currentStopName: prevIdx >= 0 ? stops[prevIdx]?.name ?? null : null,
      nextStopName: nextIdx >= 0 ? stops[nextIdx]?.name ?? null : null,
    };
  }

  let nearestIdx = 0;
  let nearestDist = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]!;
    const d = haversineDistanceMeters(vehicle.position.lat, vehicle.position.lon, s.lat, s.lon);
    if (d < nearestDist) {
      nearestDist = d;
      nearestIdx = i;
    }
  }

  const annotated: RouteStop[] = stops.map((s, idx) => ({
    ...s,
    status: idx < nearestIdx ? 'passed' : idx === nearestIdx ? 'current' : 'upcoming',
  }));

  return {
    stops: annotated,
    currentStopName: annotated[nearestIdx]?.name ?? null,
    nextStopName: annotated[nearestIdx + 1]?.name ?? null,
  };
}

function buildUnavailableRoute(
  vehicle: UnifiedVehicle,
  note: string,
): VehicleRouteDetail {
  return {
    vehicleId: vehicle.id,
    route: vehicle.route,
    operator: vehicle.operator,
    mode: vehicle.mode,
    origin: null,
    destination: vehicle.headsign ?? null,
    direction: vehicle.direction ?? null,
    currentStopName: null,
    nextStopName: null,
    available: false,
    geometrySource: 'unavailable',
    note,
    geometry: [],
    stops: [],
    color: MODE_COLORS[vehicle.mode] ?? '#007AC9',
    attribution: vehicle.attribution,
  };
}

interface DigitrafficStation {
  stationShortCode: string;
  stationName: string;
  latitude: number;
  longitude: number;
}

interface DigitrafficTrainRow {
  type: 'ARRIVAL' | 'DEPARTURE';
  stationShortCode: string;
  commercialStop?: boolean;
  cancelled?: boolean;
  scheduledTime?: string;
  actualTime?: string;
}

interface DigitrafficTrainDetail {
  trainNumber: number;
  timeTableRows?: DigitrafficTrainRow[];
}

interface FoliStop {
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
}

interface FoliTrip {
  trip_id: string;
  trip_headsign?: string;
  direction_id?: number;
  shape_id?: string;
}

interface FoliShapePoint {
  lat: number;
  lon: number;
}

interface FoliStopTime {
  stop_id: string;
  stop_sequence: number;
  arrival_time?: string;
}

interface ItsJourneyDetail {
  body?: Array<{
    calls?: Array<{
      arrivalTime?: string;
      stopPoint?: {
        shortName?: string;
        name?: string;
        location?: string; // "lat,lon"
      };
    }>;
  }>;
}

interface DigitransitRouteResponse {
  data?: {
    routes?: Array<{
      gtfsId?: string;
      shortName?: string;
      longName?: string;
      color?: string | null;
      patterns?: Array<{
        directionId?: number;
        headsign?: string;
        geometry?: Array<{ lat: number; lon: number }>;
        stops?: Array<{ gtfsId: string; name: string; lat: number; lon: number }>;
      }>;
    }>;
  };
}

/**
 * Digitransit Waltti GraphQL `feedId` hints per region.
 * Combined with strict geographic distance filtering so two cities sharing the same
 * route number (e.g. Bus 8 in Turku vs Oulu) can NEVER be confused.
 */
const WALTTI_GRAPHQL_FEEDS: Record<string, string[]> = {
  'fi-oulu': ['OULU', 'oulu'],
  'fi-jyvaskyla': ['LINKKI', 'jyvaskyla'],
  'fi-vaasa': ['Vaasa', 'vaasa'],
  'fi-rovaniemi': ['Rovaniemi', 'rovaniemi'],
  'fi-kuopio': ['Kuopio', 'kuopio'],
  'fi-lahti': ['Lahti', 'lahti'],
  'fi-joensuu': ['Joensuu', 'joensuu'],
  'fi-lappeenranta': ['Lappeenranta', 'lappeenranta'],
  'fi-hameenlinna': ['Hameenlinna', 'hameenlinna'],
  'fi-kotka': ['Kotka', 'kotka'],
  'fi-kouvola': ['Kouvola', 'kouvola'],
  'fi-mikkeli': ['Mikkeli', 'mikkeli'],
  'fi-pori': ['Pori', 'pori'],
  'fi-rauma': ['Rauma', 'rauma'],
  'fi-salo': ['Salo', 'salo'],
  'fi-kajaani': ['Kajaani', 'kajaani'],
};

const MAX_ROUTE_DISTANCE_METERS = 50_000;

interface EnturServiceJourneyResponse {
  data?: {
    serviceJourney?: {
      id?: string;
      line?: {
        publicCode?: string | null;
        name?: string | null;
        presentation?: { colour?: string | null } | null;
      } | null;
      journeyPattern?: {
        pointsOnLink?: { points?: string | null } | null;
        quays?: Array<{
          id: string;
          name: string;
          latitude: number;
          longitude: number;
        }> | null;
      } | null;
    } | null;
  };
}

/**
 * Standard Google encoded polyline decoder (precision 1e-5) for Entur `pointsOnLink.points`.
 */
function decodeEncodedPolyline(encoded: string): Array<[number, number]> {
  const coords: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lon = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lat += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lon += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    coords.push([lon / 1e5, lat / 1e5]);
  }
  return coords;
}

export interface PlannedJourneyLeg {
  mode: 'walk' | 'bus' | 'tram' | 'metro' | 'train' | 'ferry';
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
}

export interface PlannedJourneyItinerary {
  id: string;
  durationMin: number;
  distanceKm: number;
  walkMeters: number;
  walkMin: number;
  transfers: number;
  startTimeMs: number;
  endTimeMs: number;
  legs: PlannedJourneyLeg[];
}

function normalizeOtpMode(mode: string): PlannedJourneyLeg['mode'] {
  const m = mode.toUpperCase();
  if (m === 'WALK') return 'walk';
  if (m === 'TRAM') return 'tram';
  if (m === 'SUBWAY' || m === 'METRO') return 'metro';
  if (m === 'RAIL' || m === 'TRAIN') return 'train';
  if (m === 'FERRY') return 'ferry';
  return 'bus';
}

interface DigitransitPlanResponse {
  data?: {
    plan?: {
      itineraries?: Array<{
        duration?: number;
        startTime?: number;
        endTime?: number;
        walkDistance?: number;
        legs?: Array<{
          mode?: string;
          duration?: number;
          distance?: number;
          startTime?: number;
          endTime?: number;
          from?: { name?: string; lat?: number; lon?: number };
          to?: { name?: string; lat?: number; lon?: number };
          route?: { shortName?: string; longName?: string; color?: string };
          legGeometry?: { points?: string };
          intermediateStops?: Array<{ name?: string }>;
        }>;
      }>;
    };
  };
}

export interface StopDepartureItem {
  routeLabel: string;
  mode: 'bus' | 'tram' | 'metro' | 'train' | 'ferry';
  color: string;
  headsign: string;
  scheduledTimeMs: number;
  realtimeTimeMs: number;
  delaySeconds: number;
  isRealtime: boolean;
  etaMin: number;
}

export interface StopDeparturesResult {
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

export class RouteDetailService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly railShapeCache = new Map<string, { expiresAt: number; geometry: Array<[number, number]> | null }>();
  private digitrafficStations: Map<string, DigitrafficStation> | null = null;
  private foliStops: Record<string, FoliStop> | null = null;

  constructor(private readonly config: AppConfig) {}

  async getVehicleRoute(vehicle: UnifiedVehicle): Promise<VehicleRouteDetail> {
    const cacheKey = `${vehicle.region}:${vehicle.operator}:${vehicle.mode}:${vehicle.route ?? ''}:${vehicle.direction ?? ''}:${vehicle.tripId ?? ''}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const progress = annotateStopProgress(
        cached.value.stops,
        vehicle,
        vehicle.region === 'fi-rail',
      );
      return {
        ...cached.value,
        vehicleId: vehicle.id,
        stops: progress.stops,
        currentStopName: progress.currentStopName,
        nextStopName: progress.nextStopName,
      };
    }

    let detail: VehicleRouteDetail;
    try {
      if (vehicle.region === 'fi-rail' && vehicle.sourceId) {
        detail = await this.fetchDigitrafficTrainRoute(vehicle);
      } else if (vehicle.region === 'fi-turku' && vehicle.route) {
        detail = await this.fetchFoliRoute(vehicle);
      } else if (vehicle.region === 'fi-tampere' && (vehicle.tripId || vehicle.route)) {
        detail = await this.fetchItsFactoryRoute(vehicle);
      } else if (vehicle.region === 'fi-hsl') {
        detail = await this.fetchDigitransitRoute(
          vehicle,
          'https://api.digitransit.fi/routing/v2/hsl/gtfs/v1',
          'HSL / Digitransit GTFS v2',
        );
      } else if (vehicle.region === 'ee-tallinn') {
        detail = await this.fetchDigitransitRoute(
          vehicle,
          'https://api.digitransit.fi/routing/v2/finland/gtfs/v1',
          'Tallinn / Digitransit GTFS v2 (Viro)',
        );
      } else if (vehicle.region.startsWith('no-')) {
        detail = await this.fetchEnturRoute(vehicle);
      } else if (vehicle.region.startsWith('fi-')) {
        detail = await this.fetchDigitransitRoute(
          vehicle,
          'https://api.digitransit.fi/routing/v2/waltti/gtfs/v1',
          'Waltti / Digitransit GTFS v2',
        );
      } else {
        detail = buildUnavailableRoute(
          vehicle,
          `Official route geometry is not yet connected for ${vehicle.operator} (${vehicle.region}). Live vehicle position and heading remain active.`,
        );
      }
    } catch (err) {
      detail = buildUnavailableRoute(
        vehicle,
        `Could not load route details from ${vehicle.attribution.source}: ${err instanceof Error ? err.message : 'network error'}.`,
      );
    }

    if (detail.available) {
      this.cache.set(cacheKey, {
        value: detail,
        expiresAt: Date.now() + (vehicle.region === 'fi-rail' ? 25_000 : 10 * 60_000),
      });
    }
    return detail;
  }

  private async fetchDigitrafficStations(): Promise<Map<string, DigitrafficStation>> {
    if (this.digitrafficStations) return this.digitrafficStations;
    const list = await fetchJson<DigitrafficStation[]>(
      `${this.config.fintrafficBaseUrl.replace(/\/+$/, '')}/metadata/stations`,
      {
        headers: {
          'Digitraffic-User': this.config.fintrafficUserAgent,
          'Accept-Encoding': 'gzip',
        },
      },
    );
    const map = new Map<string, DigitrafficStation>();
    for (const st of list) {
      map.set(st.stationShortCode, st);
    }
    this.digitrafficStations = map;
    return map;
  }

  /**
   * Fetch exact Finnish railway track geometry from Digitransit Finland GTFS v2
   * (`routing/v2/finland/gtfs/v1`) using exact `shortName` matching and strict
   * stop-overlap validation so substring matches (e.g. `P` matching `PYO 265`)
   * can NEVER draw the wrong railway line.
   */
  private async fetchRailTrackGeometry(
    rawRoute: string | null,
    originCode: string | null,
    destCode: string | null,
    originName: string | null,
    destName: string | null,
    commercialStops: RouteStop[],
  ): Promise<Array<[number, number]> | null> {
    if (!this.config.digitransitSubscriptionKey || !rawRoute) return null;

    const spacedName = rawRoute.trim().replace(/^([A-Za-zÄÖÅäöå]+)\s*(\d+)$/, '$1 $2');
    const cacheKey = `${spacedName}:${originCode ?? ''}:${destCode ?? ''}:${commercialStops.length}`;
    const cached = this.railShapeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.geometry;
    }

    const query = `query RailShape($name: String!) {
      routes(name: $name, transportModes: [RAIL]) {
        gtfsId
        shortName
        longName
        patterns {
          headsign
          geometry { lat lon }
          stops { name lat lon }
        }
      }
    }`;

    try {
      const res = await fetchJson<DigitransitRouteResponse>(
        'https://api.digitransit.fi/routing/v2/finland/gtfs/v1',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'digitransit-subscription-key': this.config.digitransitSubscriptionKey,
          },
          body: JSON.stringify({ query, variables: { name: spacedName } }),
        },
      );

      const allRoutes = res.data?.routes ?? [];
      const targetUpper = spacedName.toUpperCase();
      const targetNoSpaceUpper = targetUpper.replace(/\s+/g, '');

      // STRICT exact shortName match first (prevents "P" matching "PYO 265" or "Pori - Tampere")
      const exactRoutes = allRoutes.filter((r) => {
        const sn = (r.shortName ?? '').trim().toUpperCase();
        return sn === targetUpper || sn.replace(/\s+/g, '') === targetNoSpaceUpper;
      });
      const candidateRoutes = exactRoutes.length > 0 ? exactRoutes : [];

      const oCode = originCode?.toUpperCase() ?? '';
      const dCode = destCode?.toUpperCase() ?? '';
      const oName = originName?.toLowerCase().replace(/\s+asema$/, '') ?? '';
      const dName = destName?.toLowerCase().replace(/\s+asema$/, '') ?? '';

      let bestScore = -1;
      let bestGeom: Array<[number, number]> | null = null;
      let bestOverlapRatio = 0;

      for (const r of candidateRoutes) {
        const gtfsId = (r.gtfsId ?? '').toUpperCase();
        const longLower = (r.longName ?? '').toLowerCase();
        for (const p of r.patterns ?? []) {
          const pts = p.geometry ?? [];
          const pStops = p.stops ?? [];
          if (pts.length < 10 || pStops.length === 0) continue;

          // Measure how many of the train's actual commercial stops lie on this pattern (< 2.5 km)
          let matchedStops = 0;
          if (commercialStops.length > 0) {
            for (const cs of commercialStops) {
              let near = false;
              for (const ps of pStops) {
                if (haversineDistanceMeters(cs.lat, cs.lon, ps.lat, ps.lon) <= 2500) {
                  near = true;
                  break;
                }
              }
              if (near) matchedStops++;
            }
          }
          const overlapRatio =
            commercialStops.length > 0 ? matchedStops / commercialStops.length : 0;

          let score = overlapRatio * 1200;
          if (oCode && dCode && gtfsId.includes(`${oCode}_${dCode}_`)) score += 500;
          else if (oCode && gtfsId.includes(`:${oCode}_`)) score += 180;
          else if (dCode && gtfsId.includes(`_${dCode}_`)) score += 180;

          if (oName && longLower.startsWith(oName)) score += 150;
          if (dName && longLower.endsWith(dName)) score += 150;

          const pHead = (p.headsign ?? '').toLowerCase();
          if (dName && pHead.includes(dName)) score += 80;

          // Slight tie-breaker favoring tighter stop-count match
          score -= Math.abs(pStops.length - commercialStops.length) * 4;

          if (score > bestScore) {
            bestScore = score;
            bestGeom = pts.map((pt) => [pt.lon, pt.lat]);
            bestOverlapRatio = overlapRatio;
          }
        }
      }

      // Hard safety gate: only accept official track shape if >= 65% of actual stops match!
      const validated = bestGeom && bestOverlapRatio >= 0.65 ? bestGeom : null;

      this.railShapeCache.set(cacheKey, {
        expiresAt: Date.now() + 24 * 60 * 60_000,
        geometry: validated,
      });
      return validated;
    } catch {
      return null;
    }
  }

  private async fetchDigitrafficTrainRoute(vehicle: UnifiedVehicle): Promise<VehicleRouteDetail> {
    const trainNum = vehicle.sourceId!;
    const [stations, trains] = await Promise.all([
      this.fetchDigitrafficStations(),
      fetchJson<DigitrafficTrainDetail[]>(
        `${this.config.fintrafficBaseUrl.replace(/\/+$/, '')}/trains/latest/${encodeURIComponent(trainNum)}`,
        {
          headers: {
            'Digitraffic-User': this.config.fintrafficUserAgent,
            'Accept-Encoding': 'gzip',
          },
        },
      ),
    ]);

    const train = trains[0];
    if (!train?.timeTableRows || train.timeTableRows.length === 0) {
      return buildUnavailableRoute(vehicle, 'No active timetable found for this train.');
    }

    const geometry: Array<[number, number]> = [];
    const commercialStops: RouteStop[] = [];
    const seenStation = new Set<string>();
    const lastActualIdx = train.timeTableRows.reduce(
      (acc, r, i) => (r.actualTime ? i : acc),
      -1,
    );

    train.timeTableRows.forEach((row, idx) => {
      const st = stations.get(row.stationShortCode);
      if (!st) return;
      const lastPt = geometry[geometry.length - 1];
      if (!lastPt || lastPt[0] !== st.longitude || lastPt[1] !== st.latitude) {
        geometry.push([st.longitude, st.latitude]);
      }
      if (!row.commercialStop || row.cancelled || seenStation.has(row.stationShortCode)) {
        return;
      }
      seenStation.add(row.stationShortCode);

      let status: RouteStop['status'] = 'upcoming';
      if (row.actualTime || idx < lastActualIdx) {
        status = 'passed';
      } else if (idx === lastActualIdx + 1) {
        status = 'current';
      }

      commercialStops.push({
        id: row.stationShortCode,
        name: st.stationName,
        lat: st.latitude,
        lon: st.longitude,
        status,
        scheduledTime: row.scheduledTime ?? null,
        actualTime: row.actualTime ?? null,
        level: 'surface',
      });
    });

    const progress = annotateStopProgress(commercialStops, vehicle, true);
    const originStop = progress.stops[0] ?? null;
    const destStop = progress.stops[progress.stops.length - 1] ?? null;
    const officialTrack = await this.fetchRailTrackGeometry(
      vehicle.route,
      originStop?.id ?? null,
      destStop?.id ?? null,
      originStop?.name ?? null,
      destStop?.name ?? null,
      progress.stops,
    );

    const hasTrack = Boolean(officialTrack && officialTrack.length >= 10);
    return {
      vehicleId: vehicle.id,
      route: vehicle.route,
      operator: vehicle.operator,
      mode: vehicle.mode,
      origin: originStop?.name ?? null,
      destination: destStop?.name ?? vehicle.headsign ?? null,
      direction: vehicle.direction ?? null,
      currentStopName: progress.currentStopName,
      nextStopName: progress.nextStopName,
      available: hasTrack || geometry.length >= 2,
      geometrySource: hasTrack ? 'official_shape' : 'stop_sequence',
      note: hasTrack
        ? null
        : 'Route connects official Digitraffic stations in timetable order (track polyline requires DIGITRANSIT_SUBSCRIPTION_KEY).',
      geometry: hasTrack ? officialTrack! : geometry,
      stops: progress.stops,
      color: MODE_COLORS.train!,
      attribution: hasTrack
        ? {
            source: 'Fintraffic Digitraffic & Digitransit Finland GTFS v2',
            license: 'CC BY 4.0',
            url: 'https://www.digitraffic.fi/en/railway-traffic/',
          }
        : vehicle.attribution,
    };
  }

  private async fetchFoliStops(): Promise<Record<string, FoliStop>> {
    if (this.foliStops) return this.foliStops;
    const stops = await fetchJson<Record<string, FoliStop>>('https://data.foli.fi/gtfs/stops');
    this.foliStops = stops;
    return stops;
  }

  private async fetchFoliRoute(vehicle: UnifiedVehicle): Promise<VehicleRouteDetail> {
    const routeRef = vehicle.route!;
    const [stopsMap, tripsRaw] = await Promise.all([
      this.fetchFoliStops(),
      fetchJson<FoliTrip[]>(`https://data.foli.fi/gtfs/trips/route/${encodeURIComponent(routeRef)}`),
    ]);
    const trips = Array.isArray(tripsRaw) ? tripsRaw : [];
    if (trips.length === 0) {
      return buildUnavailableRoute(vehicle, `No GTFS trips published for Föli route ${routeRef}.`);
    }

    const headsignLower = vehicle.headsign?.toLowerCase() ?? '';
    const matchTrip =
      (headsignLower && trips.find((t) => t.trip_headsign?.toLowerCase().includes(headsignLower))) ||
      (vehicle.direction !== undefined &&
        trips.find((t) => String(t.direction_id) === String(Number(vehicle.direction) - 1))) ||
      trips[0]!;

    const [shapePts, stopTimes] = await Promise.all([
      matchTrip.shape_id
        ? fetchJson<FoliShapePoint[]>(
            `https://data.foli.fi/gtfs/shapes/${encodeURIComponent(matchTrip.shape_id)}`,
          ).catch(() => [] as FoliShapePoint[])
        : Promise.resolve([] as FoliShapePoint[]),
      fetchJson<FoliStopTime[]>(
        `https://data.foli.fi/gtfs/stop_times/trip/${encodeURIComponent(matchTrip.trip_id)}`,
      ).catch(() => [] as FoliStopTime[]),
    ]);

    const stops: RouteStop[] = [];
    for (const st of [...stopTimes].sort((a, b) => a.stop_sequence - b.stop_sequence)) {
      const meta = stopsMap[st.stop_id];
      if (!meta) continue;
      stops.push({
        id: st.stop_id,
        name: meta.stop_name,
        lat: meta.stop_lat,
        lon: meta.stop_lon,
        status: 'unknown',
        scheduledTime: st.arrival_time ?? null,
        level: 'surface',
      });
    }

    const geometry: Array<[number, number]> =
      shapePts.length >= 2
        ? shapePts.map((p) => [p.lon, p.lat])
        : stops.map((s) => [s.lon, s.lat]);

    const progress = annotateStopProgress(stops, vehicle, false);
    return {
      vehicleId: vehicle.id,
      route: vehicle.route,
      operator: vehicle.operator,
      mode: vehicle.mode,
      origin: progress.stops[0]?.name ?? null,
      destination:
        matchTrip.trip_headsign ??
        progress.stops[progress.stops.length - 1]?.name ??
        vehicle.headsign ??
        null,
      direction: vehicle.direction ?? null,
      currentStopName: progress.currentStopName,
      nextStopName: progress.nextStopName,
      available: geometry.length >= 2,
      geometrySource: shapePts.length >= 2 ? 'official_shape' : 'stop_sequence',
      note: null,
      geometry,
      stops: progress.stops,
      color: MODE_COLORS[vehicle.mode] ?? '#007AC9',
      attribution: {
        source: 'Föli GTFS',
        license: 'CC BY 4.0',
        url: 'https://data.foli.fi/',
      },
    };
  }

  private async fetchItsFactoryRoute(vehicle: UnifiedVehicle): Promise<VehicleRouteDetail> {
    if (!vehicle.tripId || !vehicle.tripId.startsWith('https://data.itsfactory.fi/')) {
      return buildUnavailableRoute(
        vehicle,
        'No active journey reference was provided by ITS Factory for this vehicle.',
      );
    }
    const detail = await fetchJson<ItsJourneyDetail>(vehicle.tripId);
    const calls = detail.body?.[0]?.calls ?? [];
    if (calls.length === 0) {
      return buildUnavailableRoute(vehicle, 'No stop calls found for this Tampere journey.');
    }

    const stops: RouteStop[] = [];
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i]!;
      const loc = c.stopPoint?.location;
      if (!loc) continue;
      const [latStr, lonStr] = loc.split(',');
      const lat = Number(latStr);
      const lon = Number(lonStr);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      stops.push({
        id: c.stopPoint?.shortName ?? String(i),
        name: c.stopPoint?.name ?? `Stop ${c.stopPoint?.shortName ?? i + 1}`,
        lat,
        lon,
        status: 'unknown',
        scheduledTime: c.arrivalTime ?? null,
        level: 'surface',
      });
    }

    const geometry: Array<[number, number]> = stops.map((s) => [s.lon, s.lat]);
    const progress = annotateStopProgress(stops, vehicle, false);
    return {
      vehicleId: vehicle.id,
      route: vehicle.route,
      operator: vehicle.operator,
      mode: vehicle.mode,
      origin: progress.stops[0]?.name ?? null,
      destination: progress.stops[progress.stops.length - 1]?.name ?? vehicle.headsign ?? null,
      direction: vehicle.direction ?? null,
      currentStopName: progress.currentStopName,
      nextStopName: progress.nextStopName,
      available: geometry.length >= 2,
      geometrySource: 'stop_sequence',
      note: 'Connects ordered official Nysse stop calls (street-level polyline is not included in the journey endpoint).',
      geometry,
      stops: progress.stops,
      color: MODE_COLORS[vehicle.mode] ?? '#007AC9',
      attribution: {
        source: 'ITS Factory / Nysse',
        license: 'CC BY 4.0',
        url: 'https://data.itsfactory.fi/',
      },
    };
  }

  private async fetchEnturRoute(vehicle: UnifiedVehicle): Promise<VehicleRouteDetail> {
    if (!vehicle.tripId) {
      return buildUnavailableRoute(
        vehicle,
        'Entur did not include a serviceJourney ID for this live vehicle. Position and heading remain active.',
      );
    }

    const query = `query EnturJourney($id: String!) {
      serviceJourney(id: $id) {
        id
        line {
          publicCode
          name
          presentation { colour }
        }
        journeyPattern {
          pointsOnLink { points }
          quays { id name latitude longitude }
        }
      }
    }`;

    const res = await fetchJson<EnturServiceJourneyResponse>(
      'https://api.entur.io/journey-planner/v3/graphql',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ET-Client-Name': this.config.enturClientName,
        },
        body: JSON.stringify({ query, variables: { id: vehicle.tripId } }),
      },
    );

    const sj = res.data?.serviceJourney;
    const jp = sj?.journeyPattern;
    const quays = jp?.quays ?? [];
    if (quays.length === 0) {
      return buildUnavailableRoute(
        vehicle,
        `No Entur journey pattern found for ${vehicle.operator} ${vehicle.route ?? ''}.`,
      );
    }

    const encoded = jp?.pointsOnLink?.points;
    const decoded = encoded ? decodeEncodedPolyline(encoded) : [];
    const geometry: Array<[number, number]> =
      decoded.length >= 2 ? decoded : quays.map((q) => [q.longitude, q.latitude]);

    const stops: RouteStop[] = quays.map((q) => ({
      id: q.id,
      name: q.name,
      lat: q.latitude,
      lon: q.longitude,
      status: 'unknown',
      level: 'surface',
    }));

    const progress = annotateStopProgress(stops, vehicle, false);
    const rawColour = sj?.line?.presentation?.colour;
    const color =
      rawColour && /^[0-9A-Fa-f]{6}$/.test(rawColour)
        ? `#${rawColour}`
        : MODE_COLORS[vehicle.mode] ?? '#007AC9';

    return {
      vehicleId: vehicle.id,
      route: vehicle.route ?? sj?.line?.publicCode ?? null,
      operator: vehicle.operator,
      mode: vehicle.mode,
      origin: progress.stops[0]?.name ?? null,
      destination:
        vehicle.headsign ?? progress.stops[progress.stops.length - 1]?.name ?? null,
      direction: vehicle.direction ?? null,
      currentStopName: progress.currentStopName,
      nextStopName: progress.nextStopName,
      available: geometry.length >= 2,
      geometrySource: decoded.length >= 2 ? 'official_shape' : 'stop_sequence',
      note: null,
      geometry,
      stops: progress.stops,
      color,
      attribution: {
        source: 'Entur Journey Planner v3',
        license: 'NLOD',
        url: 'https://developer.entur.org/',
      },
    };
  }

  private async fetchDigitransitRoute(
    vehicle: UnifiedVehicle,
    endpoint: string,
    sourceLabel: string,
  ): Promise<VehicleRouteDetail> {
    if (!this.config.digitransitSubscriptionKey) {
      return buildUnavailableRoute(
        vehicle,
        'Street-level route shapes and stop lists require a free DIGITRANSIT_SUBSCRIPTION_KEY in .env (register at portal-api.digitransit.fi). Live vehicle tracking, heading, speed, and delay remain active.',
      );
    }

    const query = `query RouteShape($name: String!, $feeds: [String!]) {
      routes(name: $name, feeds: $feeds) {
        gtfsId
        shortName
        longName
        color
        patterns {
          directionId
          headsign
          geometry { lat lon }
          stops { gtfsId name lat lon }
        }
      }
    }`;

    const queryNoFeeds = `query RouteShape($name: String!) {
      routes(name: $name) {
        gtfsId
        shortName
        longName
        color
        patterns {
          directionId
          headsign
          geometry { lat lon }
          stops { gtfsId name lat lon }
        }
      }
    }`;

    const feedHints =
      vehicle.region === 'fi-hsl'
        ? ['HSL']
        : vehicle.region === 'ee-tallinn'
          ? ['Viro']
          : WALTTI_GRAPHQL_FEEDS[vehicle.region];

    let routes: NonNullable<NonNullable<DigitransitRouteResponse['data']>['routes']> = [];
    if (feedHints && feedHints.length > 0) {
      try {
        const res = await fetchJson<DigitransitRouteResponse>(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'digitransit-subscription-key': this.config.digitransitSubscriptionKey,
          },
          body: JSON.stringify({
            query,
            variables: { name: vehicle.route ?? '', feeds: feedHints },
          }),
        });
        routes = res.data?.routes ?? [];
      } catch {
        routes = [];
      }
    }

    if (routes.length === 0) {
      const res = await fetchJson<DigitransitRouteResponse>(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'digitransit-subscription-key': this.config.digitransitSubscriptionKey,
        },
        body: JSON.stringify({ query: queryNoFeeds, variables: { name: vehicle.route ?? '' } }),
      });
      routes = res.data?.routes ?? [];
    }

    if (routes.length === 0) {
      return buildUnavailableRoute(
        vehicle,
        `No route pattern found for line ${vehicle.route ?? ''}.`,
      );
    }

    // Score EVERY route + pattern pair by feed match, exact line number, headsign, direction,
    // AND strict geographic proximity to the live vehicle (prevents cross-city collisions like
    // Turku Bus 8 showing up for Oulu Bus 8).
    const feedHintsLower = (feedHints ?? []).map((f) => `${f.toLowerCase()}:`);
    const targetRouteLower = (vehicle.route ?? '').trim().toLowerCase();
    const headsignLower = (vehicle.headsign ?? '').trim().toLowerCase();

    let bestScore = -Infinity;
    let bestRoute: (typeof routes)[number] | null = null;
    let bestPattern: NonNullable<(typeof routes)[number]['patterns']>[number] | null = null;

    for (const r of routes) {
      const rShortLower = (r.shortName ?? '').trim().toLowerCase();
      const rGtfsLower = (r.gtfsId ?? '').toLowerCase();
      const feedMatch = feedHintsLower.some((prefix) => rGtfsLower.startsWith(prefix));
      const exactShort = rShortLower === targetRouteLower;

      for (const p of r.patterns ?? []) {
        const pStops = p.stops ?? [];
        if (pStops.length === 0) continue;

        let minDist = Infinity;
        for (const s of pStops) {
          const d = haversineDistanceMeters(
            vehicle.position.lat,
            vehicle.position.lon,
            s.lat,
            s.lon,
          );
          if (d < minDist) minDist = d;
        }
        // Hard reject patterns belonging to a different city (> 50 km away)
        if (minDist > MAX_ROUTE_DISTANCE_METERS) continue;

        let score = 0;
        if (exactShort) score += 1000;
        if (feedMatch) score += 500;
        const pHeadLower = (p.headsign ?? '').trim().toLowerCase();
        if (headsignLower && pHeadLower === headsignLower) score += 220;
        else if (headsignLower && pHeadLower.includes(headsignLower)) score += 120;
        if (vehicle.direction !== undefined) {
          if (String(p.directionId) === String(vehicle.direction)) score += 80;
          else if (String(p.directionId) === String(Number(vehicle.direction) - 1)) score += 50;
        }
        // Prefer patterns passing closest to the live vehicle position
        score -= (minDist / 1000) * 5;

        if (score > bestScore) {
          bestScore = score;
          bestRoute = r;
          bestPattern = p;
        }
      }
    }

    if (!bestRoute || !bestPattern) {
      return buildUnavailableRoute(
        vehicle,
        `No route shape found near ${vehicle.city} for line ${vehicle.route ?? ''}. Live vehicle tracking remains active.`,
      );
    }

    const routeObj = bestRoute;
    const pattern = bestPattern;

    const stops: RouteStop[] = (pattern.stops ?? []).map((s) => ({
      id: s.gtfsId,
      name: s.name,
      lat: s.lat,
      lon: s.lon,
      status: 'unknown',
      level: vehicle.mode === 'metro' && s.lon < 24.972 ? 'underground' : 'surface',
    }));

    const geometry: Array<[number, number]> = (pattern.geometry ?? []).map((p) => [p.lon, p.lat]);
    const progress = annotateStopProgress(stops, vehicle, false);
    const hexColor =
      vehicle.asset.liveryId === 'helsinki_hsl_trunk'
        ? '#FF6319'
        : vehicle.asset.liveryId === 'helsinki_hsl_train'
          ? '#8C4799'
          : routeObj?.color && /^[0-9A-Fa-f]{6}$/.test(routeObj.color)
            ? `#${routeObj.color}`
            : MODE_COLORS[vehicle.mode] ?? '#007AC9';

    return {
      vehicleId: vehicle.id,
      route: vehicle.route,
      operator: vehicle.operator,
      mode: vehicle.mode,
      origin: progress.stops[0]?.name ?? null,
      destination: pattern.headsign ?? progress.stops[progress.stops.length - 1]?.name ?? null,
      direction: vehicle.direction ?? null,
      currentStopName: progress.currentStopName,
      nextStopName: progress.nextStopName,
      available: geometry.length >= 2,
      geometrySource: geometry.length >= 2 ? 'official_shape' : 'stop_sequence',
      note: null,
      geometry: geometry.length >= 2 ? geometry : stops.map((s) => [s.lon, s.lat]),
      stops: progress.stops,
      color: hexColor,
      attribution: {
        source: sourceLabel,
        license: 'CC BY 4.0',
        url: 'https://digitransit.fi/en/',
      },
    };
  }

  /**
   * Real multi-modal A -> B transit journey planning via Digitransit OTP2 GraphQL API.
   * Returns actual transit lines, exact route geometries (rail/metro/tram/bus/walk),
   * real stop names, departure/arrival timestamps, and true wait/transfer durations.
   */
  async planJourney(params: {
    fromLat: number;
    fromLon: number;
    toLat: number;
    toLon: number;
    regionId?: string;
    numItineraries?: number;
  }): Promise<{
    itineraries: PlannedJourneyItinerary[];
    source: 'digitransit' | 'unavailable';
    note: string | null;
  }> {
    if (!this.config.digitransitSubscriptionKey) {
      return {
        itineraries: [],
        source: 'unavailable',
        note: 'Real transit routing requires DIGITRANSIT_SUBSCRIPTION_KEY in backend .env.',
      };
    }

    const region = (params.regionId ?? 'fi-hsl').toLowerCase();
    const endpoints: string[] =
      region.includes('hsl') || region.includes('helsinki')
        ? [
            'https://api.digitransit.fi/routing/v2/hsl/gtfs/v1',
            'https://api.digitransit.fi/routing/v2/finland/gtfs/v1',
          ]
        : [
            'https://api.digitransit.fi/routing/v2/finland/gtfs/v1',
            'https://api.digitransit.fi/routing/v2/waltti/gtfs/v1',
          ];

    const query = `
      query PlanJourney($fromLat: Float!, $fromLon: Float!, $toLat: Float!, $toLon: Float!, $numItineraries: Int!) {
        plan(
          from: { lat: $fromLat, lon: $fromLon }
          to: { lat: $toLat, lon: $toLon }
          numItineraries: $numItineraries
        ) {
          itineraries {
            duration
            startTime
            endTime
            walkDistance
            legs {
              mode
              duration
              distance
              startTime
              endTime
              from { name lat lon }
              to { name lat lon }
              route { shortName longName color }
              legGeometry { points }
              intermediateStops { name }
            }
          }
        }
      }
    `;

    const variables = {
      fromLat: params.fromLat,
      fromLon: params.fromLon,
      toLat: params.toLat,
      toLon: params.toLon,
      numItineraries: Math.min(8, Math.max(1, params.numItineraries ?? 5)),
    };

    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'digitransit-subscription-key': this.config.digitransitSubscriptionKey,
          },
          body: JSON.stringify({ query, variables }),
        });
        if (!res.ok) continue;

        const json = (await res.json()) as DigitransitPlanResponse;
        const rawItins = json.data?.plan?.itineraries ?? [];
        if (rawItins.length === 0) continue;

        const itineraries: PlannedJourneyItinerary[] = rawItins.map((it, idx) => {
          const rawLegs = it.legs ?? [];
          let totalMeters = 0;
          let walkMeters = 0;
          let walkSec = 0;
          let transitCount = 0;

          const legs: PlannedJourneyLeg[] = rawLegs.map((leg, lIdx) => {
            const mode = normalizeOtpMode(leg.mode ?? 'WALK');
            const isWalk = mode === 'walk';
            const distM = Math.max(0, Math.round(leg.distance ?? 0));
            const durSec = Math.max(0, Math.round(leg.duration ?? 0));
            const durMin = Math.max(1, Math.round(durSec / 60));
            totalMeters += distM;

            if (isWalk) {
              walkMeters += distM;
              walkSec += durSec;
            } else {
              transitCount += 1;
            }

            const decoded = leg.legGeometry?.points
              ? decodeEncodedPolyline(leg.legGeometry.points)
              : [];
            const geometry: Array<[number, number]> =
              decoded.length >= 2
                ? decoded
                : leg.from?.lon !== undefined &&
                    leg.from?.lat !== undefined &&
                    leg.to?.lon !== undefined &&
                    leg.to?.lat !== undefined
                  ? [
                      [leg.from.lon, leg.from.lat],
                      [leg.to.lon, leg.to.lat],
                    ]
                  : [];

            const shortName = leg.route?.shortName?.trim() ?? '';
            const isHslTrunkBus = mode === 'bus' && HSL_TRUNK_BUS_ROUTES.has(shortName);
            const rawColor = leg.route?.color;
            const color = isWalk
              ? '#64748B'
              : isHslTrunkBus
                ? '#FF6319'
                : mode === 'train'
                  ? '#8C4799'
                  : rawColor && /^[0-9A-Fa-f]{6}$/.test(rawColor)
                    ? `#${rawColor}`
                    : MODE_COLORS[mode] ?? '#007AC9';

            const prevLeg = lIdx > 0 ? rawLegs[lIdx - 1] : undefined;
            const nextLeg = lIdx < rawLegs.length - 1 ? rawLegs[lIdx + 1] : undefined;
            let waitMin: number | undefined;
            if (isWalk && prevLeg && nextLeg && prevLeg.mode !== 'WALK' && nextLeg.mode !== 'WALK') {
              const gapSec =
                ((nextLeg.startTime ?? 0) - (prevLeg.endTime ?? 0)) / 1000 - durSec;
              if (gapSec > 30) {
                waitMin = Math.round(gapSec / 60);
              }
            }

            return {
              mode,
              routeLabel: isWalk ? undefined : leg.route?.shortName ?? mode.toUpperCase(),
              color,
              geometry,
              fromName: leg.from?.name ?? 'Origin',
              toName: leg.to?.name ?? 'Destination',
              durationMin: durMin,
              distanceMeters: distM,
              startTimeMs: leg.startTime ?? it.startTime ?? Date.now(),
              endTimeMs: leg.endTime ?? (leg.startTime ?? Date.now()) + durSec * 1000,
              waitMin,
              intermediateStopCount: isWalk ? undefined : leg.intermediateStops?.length,
            };
          });

          const startTimeMs = it.startTime ?? legs[0]?.startTimeMs ?? Date.now();
          const endTimeMs =
            it.endTime ?? legs[legs.length - 1]?.endTimeMs ?? startTimeMs;
          const durationMin = Math.max(
            1,
            Math.round((it.duration ?? (endTimeMs - startTimeMs) / 1000) / 60),
          );

          return {
            id: `otp-${idx}-${startTimeMs}`,
            durationMin,
            distanceKm: Number((totalMeters / 1000).toFixed(1)),
            walkMeters: Math.round(it.walkDistance ?? walkMeters),
            walkMin: Math.max(0, Math.round(walkSec / 60)),
            transfers: Math.max(0, transitCount - 1),
            startTimeMs,
            endTimeMs,
            legs,
          };
        });

        return { itineraries, source: 'digitransit', note: null };
      } catch {
        // Try next endpoint
      }
    }

    return {
      itineraries: [],
      source: 'unavailable',
      note: 'No real transit itineraries found for this origin and destination.',
    };
  }

  /**
   * Look up a real transit stop (by coordinates or GTFS id) and fetch upcoming departures
   * from Digitransit Routing v2 GraphQL API.
   */
  async getStopDepartures(params: {
    lat: number;
    lon: number;
    stopId?: string;
    name?: string;
    regionId?: string;
    count?: number;
  }): Promise<StopDeparturesResult> {
    if (!this.config.digitransitSubscriptionKey) {
      return {
        stop: null,
        departures: [],
        source: 'unavailable',
        note: 'Upcoming departures require DIGITRANSIT_SUBSCRIPTION_KEY in backend .env.',
      };
    }

    const region = (params.regionId ?? 'fi-hsl').toLowerCase();
    const endpoints: string[] =
      region.includes('hsl') || region.includes('helsinki')
        ? [
            'https://api.digitransit.fi/routing/v2/hsl/gtfs/v1',
            'https://api.digitransit.fi/routing/v2/finland/gtfs/v1',
          ]
        : [
            'https://api.digitransit.fi/routing/v2/finland/gtfs/v1',
            'https://api.digitransit.fi/routing/v2/waltti/gtfs/v1',
          ];

    const count = Math.min(24, Math.max(4, params.count ?? 14));
    const query = `
      query StopDepartures($lat: Float!, $lon: Float!, $count: Int!) {
        stopsByRadius(lat: $lat, lon: $lon, radius: 180, first: 1) {
          edges {
            node {
              stop {
                gtfsId
                name
                code
                lat
                lon
                stoptimesWithoutPatterns(numberOfDepartures: $count) {
                  scheduledDeparture
                  realtimeDeparture
                  departureDelay
                  realtime
                  serviceDay
                  headsign
                  trip {
                    route {
                      shortName
                      mode
                      color
                    }
                  }
                }
              }
            }
          }
        }
      }
    `;

    interface RawStopResponse {
      data?: {
        stopsByRadius?: {
          edges?: Array<{
            node?: {
              stop?: {
                gtfsId?: string;
                name?: string;
                code?: string | null;
                lat?: number;
                lon?: number;
                stoptimesWithoutPatterns?: Array<{
                  scheduledDeparture?: number;
                  realtimeDeparture?: number;
                  departureDelay?: number;
                  realtime?: boolean;
                  serviceDay?: number;
                  headsign?: string;
                  trip?: {
                    route?: {
                      shortName?: string;
                      mode?: string;
                      color?: string;
                    };
                  };
                }>;
              };
            };
          }>;
        };
      };
    }

    const nowMs = Date.now();
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'digitransit-subscription-key': this.config.digitransitSubscriptionKey,
          },
          body: JSON.stringify({
            query,
            variables: { lat: params.lat, lon: params.lon, count },
          }),
        });
        if (!res.ok) continue;

        const json = (await res.json()) as RawStopResponse;
        const stop = json.data?.stopsByRadius?.edges?.[0]?.node?.stop;
        if (!stop || stop.lat === undefined || stop.lon === undefined) continue;

        const departures: StopDepartureItem[] = (stop.stoptimesWithoutPatterns ?? [])
          .map((st) => {
            const serviceDay = st.serviceDay ?? Math.floor(nowMs / 1000);
            const schedMs = (serviceDay + (st.scheduledDeparture ?? 0)) * 1000;
            const rtMs = (serviceDay + (st.realtimeDeparture ?? st.scheduledDeparture ?? 0)) * 1000;
            const rawMode = normalizeOtpMode(st.trip?.route?.mode ?? 'BUS');
            const mode: StopDepartureItem['mode'] = rawMode === 'walk' ? 'bus' : rawMode;
            const routeLabel = st.trip?.route?.shortName?.trim() || mode.toUpperCase();
            const isTrunk = mode === 'bus' && HSL_TRUNK_BUS_ROUTES.has(routeLabel);
            const rawColor = st.trip?.route?.color;
            const color = isTrunk
              ? '#FF6319'
              : mode === 'train'
                ? '#8C4799'
                : rawColor && /^[0-9A-Fa-f]{6}$/.test(rawColor)
                  ? `#${rawColor}`
                  : MODE_COLORS[mode] ?? '#007AC9';
            const etaMin = Math.max(0, Math.round((rtMs - nowMs) / 60_000));

            return {
              routeLabel,
              mode,
              color,
              headsign: st.headsign ?? '',
              scheduledTimeMs: schedMs,
              realtimeTimeMs: rtMs,
              delaySeconds: Math.round(st.departureDelay ?? 0),
              isRealtime: Boolean(st.realtime),
              etaMin,
            };
          })
          .sort((a, b) => a.realtimeTimeMs - b.realtimeTimeMs);

        return {
          stop: {
            id: stop.gtfsId ?? params.stopId ?? `${params.lat},${params.lon}`,
            name: stop.name ?? params.name ?? 'Transit Stop',
            code: stop.code ?? null,
            lat: stop.lat,
            lon: stop.lon,
          },
          departures,
          source: 'digitransit',
          note: null,
        };
      } catch {
        // Try next endpoint
      }
    }

    return {
      stop: params.name
        ? {
            id: params.stopId ?? `${params.lat},${params.lon}`,
            name: params.name,
            code: null,
            lat: params.lat,
            lon: params.lon,
          }
        : null,
      departures: [],
      source: 'unavailable',
      note: 'No upcoming departures found for this stop.',
    };
  }
}
