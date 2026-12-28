import type { CityInfo, RegionInfo, TransportMode } from '@interscope/shared-types';

export interface ResolvedCityLocation {
  region: RegionInfo;
  city: CityInfo;
  countrySlug: string;
  citySlug: string;
}

export interface CountrySummary {
  code: string;
  slug: string;
  name: string;
  regions: RegionInfo[];
}

/**
 * Fallback catalog used ONLY if the backend `/api/v1/regions` endpoint is unreachable
 * during static generation / offline builds. At runtime the web app fetches the live
 * catalog from the backend so adding new countries requires zero frontend route changes.
 */
const FALLBACK_REGIONS: RegionInfo[] = [
  {
    id: 'fi-hsl',
    country: 'FI',
    countryName: 'Finland',
    adminArea: 'Uusimaa',
    city: 'Helsinki',
    name: 'Helsinki Metropolitan Area',
    cities: [
      { id: 'helsinki', name: 'Helsinki', center: { lat: 60.1699, lon: 24.9384 }, zoom: 13.8 },
      { id: 'espoo', name: 'Espoo', center: { lat: 60.2055, lon: 24.6559 }, zoom: 13.0 },
      { id: 'vantaa', name: 'Vantaa', center: { lat: 60.2934, lon: 25.0378 }, zoom: 13.0 },
      { id: 'kauniainen', name: 'Kauniainen', center: { lat: 60.2102, lon: 24.7267 }, zoom: 14.0 },
    ],
    operators: ['HSL', 'VR'],
    modes: ['bus', 'tram', 'metro', 'train', 'ferry'],
    bbox: [24.45, 60.05, 25.35, 60.45],
    center: { lat: 60.1699, lon: 24.9384 },
    defaultZoom: 13.6,
    coverage: 'full',
    coverageNote: null,
    feeds: ['HSL HFP v2 MQTT', 'Fintraffic Digitraffic'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'HSL / Digitransit & Fintraffic Digitraffic',
      license: 'CC BY 4.0',
      url: 'https://digitransit.fi/en/',
    },
  },
  {
    id: 'fi-tampere',
    country: 'FI',
    countryName: 'Finland',
    adminArea: 'Pirkanmaa',
    city: 'Tampere',
    name: 'Tampere Region (Nysse)',
    cities: [
      { id: 'tampere', name: 'Tampere', center: { lat: 61.4978, lon: 23.761 }, zoom: 13.4 },
      { id: 'nokia', name: 'Nokia', center: { lat: 61.4774, lon: 23.5053 }, zoom: 13.2 },
      { id: 'ylojarvi', name: 'Ylöjärvi', center: { lat: 61.5572, lon: 23.5963 }, zoom: 13.2 },
      { id: 'kangasala', name: 'Kangasala', center: { lat: 61.4638, lon: 24.0658 }, zoom: 13.0 },
      { id: 'pirkkala', name: 'Pirkkala', center: { lat: 61.4664, lon: 23.6439 }, zoom: 13.2 },
    ],
    operators: ['Nysse', 'Tampere Tramway'],
    modes: ['bus', 'tram'],
    bbox: [23.2, 61.2, 24.4, 61.85],
    center: { lat: 61.4978, lon: 23.761 },
    defaultZoom: 13.4,
    coverage: 'full',
    coverageNote: null,
    feeds: ['ITS Factory Vehicle Activity'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'ITS Factory / Nysse',
      license: 'CC BY 4.0',
      url: 'https://data.itsfactory.fi/journeys/api/1/vehicle-activity',
    },
  },
  {
    id: 'fi-turku',
    country: 'FI',
    countryName: 'Finland',
    adminArea: 'Southwest Finland',
    city: 'Turku',
    name: 'Turku Region (Föli)',
    cities: [
      { id: 'turku', name: 'Turku', center: { lat: 60.4518, lon: 22.2666 }, zoom: 13.4 },
      { id: 'kaarina', name: 'Kaarina', center: { lat: 60.4071, lon: 22.369 }, zoom: 13.2 },
      { id: 'raisio', name: 'Raisio', center: { lat: 60.486, lon: 22.1689 }, zoom: 13.2 },
      { id: 'naantali', name: 'Naantali', center: { lat: 60.4675, lon: 22.0258 }, zoom: 13.2 },
    ],
    operators: ['Föli'],
    modes: ['bus'],
    bbox: [21.5, 60.05, 22.75, 60.7],
    center: { lat: 60.4518, lon: 22.2666 },
    defaultZoom: 13.4,
    coverage: 'full',
    coverageNote: null,
    feeds: ['Föli SIRI-VM'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Föli / Turku Region Public Transport',
      license: 'CC BY 4.0',
      url: 'https://data.foli.fi/',
    },
  },
  {
    id: 'fi-rail',
    country: 'FI',
    countryName: 'Finland',
    adminArea: 'Nationwide',
    city: 'Helsinki',
    name: 'Finland Railways (VR)',
    cities: [
      { id: 'helsinki-rail', name: 'Helsinki', center: { lat: 60.1719, lon: 24.9414 }, zoom: 11.5 },
      { id: 'tampere-rail', name: 'Tampere', center: { lat: 61.4986, lon: 23.7739 }, zoom: 10.8 },
      { id: 'turku-rail', name: 'Turku', center: { lat: 60.4539, lon: 22.2535 }, zoom: 10.8 },
      { id: 'oulu-rail', name: 'Oulu', center: { lat: 65.0121, lon: 25.4651 }, zoom: 10.5 },
      { id: 'jyvaskyla-rail', name: 'Jyväskylä', center: { lat: 62.2426, lon: 25.7473 }, zoom: 10.5 },
      { id: 'kuopio-rail', name: 'Kuopio', center: { lat: 62.8924, lon: 27.677 }, zoom: 10.5 },
    ],
    operators: ['VR'],
    modes: ['train'],
    bbox: [20.5, 59.7, 31.6, 68.5],
    center: { lat: 61.5, lon: 24.9 },
    defaultZoom: 6.4,
    coverage: 'full',
    coverageNote: null,
    feeds: ['Fintraffic Digitraffic'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Fintraffic / Digitraffic',
      license: 'CC BY 4.0',
      url: 'https://www.digitraffic.fi/en/railway-traffic/',
    },
  },
  {
    id: 'ee-tallinn',
    country: 'EE',
    countryName: 'Estonia',
    adminArea: 'Harju County',
    city: 'Tallinn',
    name: 'Tallinn Public Transport',
    cities: [
      { id: 'tallinn', name: 'Tallinn', center: { lat: 59.437, lon: 24.7536 }, zoom: 13.4 },
    ],
    operators: ['Tallinna Linnatranspordi AS'],
    modes: ['bus', 'tram'],
    bbox: [24.55, 59.32, 24.96, 59.52],
    center: { lat: 59.437, lon: 24.7536 },
    defaultZoom: 13.4,
    coverage: 'full',
    coverageNote: null,
    feeds: ['Tallinna Transport GPS'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Tallinna Transport',
      license: 'Open data (transport.tallinn.ee)',
      url: 'https://transport.tallinn.ee/',
    },
  },
  {
    id: 'no-bergen',
    country: 'NO',
    countryName: 'Norway',
    adminArea: 'Vestland',
    city: 'Bergen',
    name: 'Bergen Region (Skyss)',
    cities: [
      { id: 'bergen', name: 'Bergen', center: { lat: 60.3913, lon: 5.3221 }, zoom: 13.2 },
    ],
    operators: ['SKY', 'VYG'],
    modes: ['bus', 'ferry', 'train'],
    bbox: [5.15, 60.28, 5.52, 60.52],
    center: { lat: 60.3913, lon: 5.3221 },
    defaultZoom: 13.2,
    coverage: 'full',
    coverageNote: null,
    feeds: ['Entur Realtime Vehicles'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Entur / Skyss',
      license: 'NLOD',
      url: 'https://developer.entur.org/',
    },
  },
  {
    id: 'no-trondheim',
    country: 'NO',
    countryName: 'Norway',
    adminArea: 'Trøndelag',
    city: 'Trondheim',
    name: 'Trondheim Region (AtB)',
    cities: [
      { id: 'trondheim', name: 'Trondheim', center: { lat: 63.4305, lon: 10.3951 }, zoom: 13.2 },
    ],
    operators: ['ATB', 'SJN'],
    modes: ['bus', 'tram', 'ferry', 'train'],
    bbox: [10.18, 63.34, 10.62, 63.49],
    center: { lat: 63.4305, lon: 10.3951 },
    defaultZoom: 13.2,
    coverage: 'full',
    coverageNote: null,
    feeds: ['Entur Realtime Vehicles'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Entur / AtB',
      license: 'NLOD',
      url: 'https://developer.entur.org/',
    },
  },
  {
    id: 'no-stavanger',
    country: 'NO',
    countryName: 'Norway',
    adminArea: 'Rogaland',
    city: 'Stavanger',
    name: 'Stavanger & Sandnes (Kolumbus)',
    cities: [
      { id: 'stavanger', name: 'Stavanger', center: { lat: 58.97, lon: 5.7331 }, zoom: 13.0 },
      { id: 'sandnes', name: 'Sandnes', center: { lat: 58.8524, lon: 5.7352 }, zoom: 13.2 },
    ],
    operators: ['KOL'],
    modes: ['bus', 'ferry'],
    bbox: [5.52, 58.82, 5.88, 59.06],
    center: { lat: 58.97, lon: 5.7331 },
    defaultZoom: 13.0,
    coverage: 'full',
    coverageNote: null,
    feeds: ['Entur Realtime Vehicles'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Entur / Kolumbus',
      license: 'NLOD',
      url: 'https://developer.entur.org/',
    },
  },
  {
    id: 'no-oslo',
    country: 'NO',
    countryName: 'Norway',
    adminArea: 'Oslo & Akershus',
    city: 'Oslo',
    name: 'Oslo Region',
    cities: [
      { id: 'oslo', name: 'Oslo', center: { lat: 59.9139, lon: 10.7522 }, zoom: 12.8 },
    ],
    operators: ['VYG', 'FLT', 'NBU', 'VYX'],
    modes: ['train', 'bus'],
    bbox: [10.52, 59.78, 11.08, 60.08],
    center: { lat: 59.9139, lon: 10.7522 },
    defaultZoom: 12.8,
    coverage: 'partial',
    coverageNote: 'Rail and regional coaches only; city Ruter vehicles are not published to Entur.',
    feeds: ['Entur Realtime Vehicles'],
    simulated: false,
    active: true,
    status: 'idle',
    vehicleCount: 0,
    attribution: {
      source: 'Entur',
      license: 'NLOD',
      url: 'https://developer.entur.org/',
    },
  },
];

export function slugifySegment(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildCityPath(countryCode: string, citySlugOrName: string): string {
  return `/${slugifySegment(countryCode)}/${slugifySegment(citySlugOrName)}`;
}

export function buildRoutePath(
  countryCode: string,
  citySlugOrName: string,
  mode: TransportMode,
  route?: string | null,
): string {
  const base = buildCityPath(countryCode, citySlugOrName);
  const routeSlug = route ? `${mode}-${slugifySegment(route)}` : mode;
  return `${base}/${routeSlug}`;
}

/**
 * Fetch the live region catalog from the backend (ISR cached for 5 min) so newly added
 * countries/regions/cities automatically become routable SEO pages worldwide.
 */
export async function fetchRegionsCatalog(): Promise<RegionInfo[]> {
  const apiBase =
    process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';
  try {
    const res = await fetch(`${apiBase}/api/v1/regions`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return FALLBACK_REGIONS;
    const json = (await res.json()) as { regions?: RegionInfo[] };
    if (!Array.isArray(json.regions) || json.regions.length === 0) return FALLBACK_REGIONS;
    return json.regions;
  } catch {
    return FALLBACK_REGIONS;
  }
}

export function groupRegionsByCountry(regions: RegionInfo[]): CountrySummary[] {
  const map = new Map<string, CountrySummary>();
  for (const r of regions) {
    const slug = slugifySegment(r.country);
    const existing = map.get(slug);
    if (existing) {
      existing.regions.push(r);
    } else {
      map.set(slug, {
        code: r.country.toUpperCase(),
        slug,
        name: r.countryName,
        regions: [r],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function resolveCountry(
  countrySlug: string,
  regions: RegionInfo[],
): CountrySummary | null {
  const target = slugifySegment(countrySlug);
  return groupRegionsByCountry(regions).find((c) => c.slug === target) ?? null;
}

/**
 * Resolve `/{country}/{city}` against the region catalog by matching:
 * 1) exact `city.id` or slugified `city.name`
 * 2) exact `region.id` (e.g. `/fi/fi-hsl` or `/fi/fi-rail`)
 * 3) slugified `region.city` fallback
 */
export function resolveCityLocation(
  countrySlug: string,
  citySlug: string,
  regions: RegionInfo[],
): ResolvedCityLocation | null {
  const country = resolveCountry(countrySlug, regions);
  if (!country) return null;
  const targetCity = slugifySegment(citySlug);

  for (const region of country.regions) {
    for (const city of region.cities) {
      if (slugifySegment(city.id) === targetCity || slugifySegment(city.name) === targetCity) {
        return {
          region,
          city,
          countrySlug: country.slug,
          citySlug: slugifySegment(city.name),
        };
      }
    }
  }

  for (const region of country.regions) {
    if (slugifySegment(region.id) === targetCity || slugifySegment(region.city) === targetCity) {
      const primaryCity = region.cities[0] ?? {
        id: `${region.id}:all`,
        name: region.city || region.name,
        center: region.center,
        zoom: region.defaultZoom,
      };
      return {
        region,
        city: primaryCity,
        countrySlug: country.slug,
        citySlug: slugifySegment(primaryCity.name),
      };
    }
  }

  return null;
}

export function inferModeFromRouteSlug(slug: string): TransportMode | null {
  const s = slug.toLowerCase();
  if (s === 'tram' || s.startsWith('tram-')) return 'tram';
  if (s === 'metro' || s.startsWith('metro-')) return 'metro';
  if (s === 'train' || s.startsWith('train-')) return 'train';
  if (s === 'ferry' || s.startsWith('ferry-')) return 'ferry';
  if (s === 'bus' || s.startsWith('bus-')) return 'bus';
  return null;
}

export function formatRouteSlugLabel(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part, idx) =>
      idx === 0 ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part.toUpperCase(),
    )
    .join(' ');
}
