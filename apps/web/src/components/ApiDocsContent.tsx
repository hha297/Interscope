'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';

type CodeLang = 'curl' | 'ts' | 'python';

const GITHUB_URL = 'https://github.com/hha297/Interscope';

const SECTIONS = [
  { id: 'overview', num: '01', labelKey: 'apiDocs.toc.overview', fallback: 'Overview' },
  { id: 'authentication', num: '02', labelKey: 'apiDocs.toc.authentication', fallback: 'Authentication' },
  { id: 'quickstart', num: '03', labelKey: 'apiDocs.toc.quickstart', fallback: 'Quick Start' },
  { id: 'endpoints', num: '04', labelKey: 'apiDocs.toc.endpoints', fallback: 'Endpoints' },
  { id: 'filtering', num: '05', labelKey: 'apiDocs.toc.filtering', fallback: 'Filtering & Sort' },
  { id: 'schema', num: '06', labelKey: 'apiDocs.toc.schema', fallback: 'Vehicle Schema' },
  { id: 'websocket', num: '07', labelKey: 'apiDocs.toc.websocket', fallback: 'WebSocket Stream' },
  { id: 'freshness', num: '08', labelKey: 'apiDocs.toc.freshness', fallback: 'Errors & TTL' },
  { id: 'sources', num: '09', labelKey: 'apiDocs.toc.sources', fallback: 'Data & Attribution' },
  { id: 'roadmap', num: '10', labelKey: 'apiDocs.toc.roadmap', fallback: 'Roadmap' },
] as const;

interface EndpointParam {
  name: string;
  type: string;
  required?: boolean;
  desc: string;
}

interface EndpointSpec {
  id: string;
  method: 'GET' | 'WS';
  path: string;
  summary: string;
  desc: string;
  params: EndpointParam[];
  example: string;
}

const ENDPOINTS: EndpointSpec[] = [
  {
    id: 'ep-health',
    method: 'GET',
    path: '/api/v1/health',
    summary: 'Health & adapter status',
    desc: 'Returns backend uptime, active region adapters, vehicle counts, and any upstream feed errors.',
    params: [],
    example: 'curl "http://localhost:8080/api/v1/health"',
  },
  {
    id: 'ep-regions',
    method: 'GET',
    path: '/api/v1/regions',
    summary: 'List supported regions & cities',
    desc: 'Discovers available countries, regions, cities, bounds, and active operators registered in the catalog.',
    params: [
      { name: 'country', type: 'string', desc: 'Optional ISO 3166-1 alpha-2 filter (e.g. FI, EE, NO).' },
    ],
    example: 'curl "http://localhost:8080/api/v1/regions?country=FI"',
  },
  {
    id: 'ep-operators',
    method: 'GET',
    path: '/api/v1/operators',
    summary: 'List transit operators',
    desc: 'Returns operator metadata, attribution URLs, and licensing details for connected feeds.',
    params: [
      { name: 'region', type: 'string', desc: 'Optional region identifier filter.' },
    ],
    example: 'curl "http://localhost:8080/api/v1/operators"',
  },
  {
    id: 'ep-routes',
    method: 'GET',
    path: '/api/v1/routes',
    summary: 'Query active routes',
    desc: 'Lists normalized transit routes currently operating inside a region or city.',
    params: [
      { name: 'region', type: 'string', desc: 'Region identifier (e.g. fi-hsl).' },
      { name: 'modes', type: 'string', desc: 'Comma-separated modes: bus,tram,metro,train,ferry.' },
    ],
    example: 'curl "http://localhost:8080/api/v1/routes?region=fi-hsl&modes=tram,metro"',
  },
  {
    id: 'ep-stops',
    method: 'GET',
    path: '/api/v1/stops',
    summary: 'Search stops near a point',
    desc: 'Returns stops matching a query or bounding box with coordinates and serving modes.',
    params: [
      { name: 'region', type: 'string', desc: 'Region identifier.' },
      { name: 'q', type: 'string', desc: 'Optional stop name substring.' },
    ],
    example: 'curl "http://localhost:8080/api/v1/stops?region=fi-hsl&q=Central"',
  },
  {
    id: 'ep-vehicles',
    method: 'GET',
    path: '/api/v1/vehicles',
    summary: 'Query live vehicles',
    desc: 'Primary snapshot endpoint returning normalized live transit vehicles with position, heading, speed, delay, and physical consist metadata.',
    params: [
      { name: 'country', type: 'string', desc: 'ISO country filter (e.g. FI).' },
      { name: 'region', type: 'string', desc: 'Region filter (e.g. fi-hsl).' },
      { name: 'modes', type: 'string', desc: 'Comma-separated modes: bus,tram,metro,train,ferry.' },
      { name: 'status', type: 'string', desc: 'live | stale | all (default: live).' },
      { name: 'sort', type: 'string', desc: 'delay | speed | updatedAt.' },
      { name: 'order', type: 'string', desc: 'asc | desc.' },
      { name: 'limit', type: 'number', desc: 'Max results per response (1–500).' },
    ],
    example: 'curl "http://localhost:8080/api/v1/vehicles?country=FI&modes=bus,tram&status=live&sort=delay&order=desc&limit=20"',
  },
  {
    id: 'ep-vehicle-by-id',
    method: 'GET',
    path: '/api/v1/vehicles/:id',
    summary: 'Get a single vehicle',
    desc: 'Fetches the latest normalized snapshot for a specific vehicle ID.',
    params: [
      { name: 'id', type: 'string', required: true, desc: 'URL-encoded unified vehicle ID.' },
    ],
    example: 'curl "http://localhost:8080/api/v1/vehicles/fi-hsl%3Atram%3A4-1"',
  },
  {
    id: 'ep-vehicle-route',
    method: 'GET',
    path: '/api/v1/vehicles/:id/route',
    summary: 'Get vehicle route shape & stops',
    desc: 'Returns the ordered stop list (passed / current / upcoming) and official street/track polyline geometry for a vehicle.',
    params: [
      { name: 'id', type: 'string', required: true, desc: 'URL-encoded unified vehicle ID.' },
    ],
    example: 'curl "http://localhost:8080/api/v1/vehicles/fi-hsl%3Atram%3A4-1/route"',
  },
  {
    id: 'ep-plan',
    method: 'GET',
    path: '/api/v1/plan',
    summary: 'Multi-modal journey planner (OTP2)',
    desc: 'Computes real A → B transit itineraries with decoded leg polylines, exact stop names, transfer wait times, and intermediate stop counts.',
    params: [
      { name: 'fromLat', type: 'number', required: true, desc: 'Origin latitude.' },
      { name: 'fromLon', type: 'number', required: true, desc: 'Origin longitude.' },
      { name: 'toLat', type: 'number', required: true, desc: 'Destination latitude.' },
      { name: 'toLon', type: 'number', required: true, desc: 'Destination longitude.' },
      { name: 'regionId', type: 'string', desc: 'Routing region hint (e.g. fi-hsl).' },
      { name: 'numItineraries', type: 'number', desc: 'Max itineraries to return (1–8, default: 5).' },
    ],
    example: 'curl "http://localhost:8080/api/v1/plan?fromLat=60.279&fromLon=24.853&toLat=60.171&toLon=24.941&regionId=fi-hsl&numItineraries=5"',
  },
  {
    id: 'ep-ws',
    method: 'WS',
    path: '/api/v1/realtime',
    summary: 'Realtime vehicle delta stream',
    desc: 'Low-latency WebSocket feed streaming incremental vehicle position updates scoped to your subscribed region and mode filters.',
    params: [
      { name: 'region', type: 'string', desc: 'Initial region subscription sent in JSON frame.' },
      { name: 'modes', type: 'string[]', desc: 'Optional mode filter array.' },
    ],
    example: 'wscat -c "ws://localhost:8080/api/v1/realtime"',
  },
];

const QUICKSTART_SNIPPETS: Record<CodeLang, string> = {
  curl: `# Fetch top 20 delayed live buses or trams
curl "http://localhost:8080/api/v1/vehicles?modes=bus,tram&status=live&sort=delay&order=desc&limit=20" \\
  -H "Accept: application/json"

# Plan a real multi-modal journey (A -> B)
curl "http://localhost:8080/api/v1/plan?fromLat=60.279&fromLon=24.853&toLat=60.171&toLon=24.941&numItineraries=5"`,
  ts: `const res = await fetch(
  'http://localhost:8080/api/v1/vehicles?modes=bus,tram&status=live&limit=20',
  { headers: { Accept: 'application/json' } }
);
const { vehicles } = await res.json();

for (const v of vehicles) {
  console.log(\`\${v.mode} \${v.route} @ \${v.position.lat}, \${v.position.lon} (\${v.speedKmh} km/h)\`);
}`,
  python: `import requests

resp = requests.get(
    "http://localhost:8080/api/v1/vehicles",
    params={"modes": "bus,tram", "status": "live", "limit": 20},
    timeout=10,
)
resp.raise_for_status()

for v in resp.json().get("vehicles", []):
    print(f"{v['mode']} {v['route']} -> {v['position']['lat']}, {v['position']['lon']}")`,
};

const VEHICLE_SCHEMA_SAMPLE = `{
  "id": "fi-hsl:tram:4-1",
  "region": "fi-hsl",
  "operator": "HSL",
  "mode": "tram",
  "route": "4",
  "headsign": "Katajanokka",
  "position": { "lat": 60.1699, "lon": 24.9384 },
  "bearing": 112,
  "speedKmh": 28,
  "delaySeconds": 30,
  "freshness": "live",
  "updatedAt": "2026-12-29T20:14:22.000Z",
  "asset": {
    "liveryId": "helsinki_hsl_tram",
    "model": "tram_module",
    "lengthMeters": 27.6,
    "carCount": 3,
    "articulation": "articulated"
  },
  "attribution": {
    "source": "HSL / Digitransit (HFP v2)",
    "license": "CC BY 4.0",
    "url": "https://digitransit.fi/en/"
  }
}`;

function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold cursor-pointer transition-all ${
        copied
          ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-400'
          : 'border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[#f37338]/50 hover:text-[var(--text-primary)]'
      }`}
    >
      {copied ? '✓ Copied' : label}
    </button>
  );
}

function SectionHeading({ num, title }: { num: string; title: string }) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <span className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-xs font-bold tabular-nums bg-gradient-to-br from-[#f37338] to-[#cf4500] text-white shadow-[0_4px_12px_-3px_rgba(243,115,56,0.45)] shrink-0">
        {num}
      </span>
      <h2 className="m-0 text-[19px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
        {title}
      </h2>
    </div>
  );
}

export function ApiDocsContent() {
  const { t } = useTranslation();
  const [activeSection, setActiveSection] = useState<string>('overview');
  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [openEndpointId, setOpenEndpointId] = useState<string | null>('ep-vehicles');

  useEffect(() => {
    const ids = SECTIONS.map((s) => s.id);
    const onScroll = () => {
      let current = ids[0]!;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= 140) current = id;
      }
      setActiveSection(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="max-w-[1200px] mx-auto w-full px-5 py-6 grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-6 items-start">
      {/* Sticky Numbered Sidebar (aligned with navbar container) */}
      <aside className="lg:sticky lg:top-[84px] lg:self-start lg:max-h-[calc(100dvh-104px)] lg:overflow-y-auto" aria-label={t('shell.onThisPage')}>
        <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-4 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.2)]">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.08em] uppercase text-[#f37338] mb-3 px-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#f37338]" />
            <span>{t('shell.onThisPage')}</span>
          </div>

          <nav className="flex flex-col gap-0.5">
            {SECTIONS.map((sec) => {
              const active = activeSection === sec.id;
              return (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13.5px] font-medium no-underline transition-all ${
                    active
                      ? 'bg-[#f37338]/12 text-[#f37338] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className={`text-[11px] font-bold tabular-nums w-5 ${
                      active ? 'text-[#f37338]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {sec.num}
                  </span>
                  <span className="truncate">{t(sec.labelKey, sec.fallback)}</span>
                </a>
              );
            })}
          </nav>

          <div className="mt-4 pt-4 border-t border-[var(--hairline)] px-2 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-[11.5px] font-semibold">
              <span className="text-[var(--text-muted)]">Spec Version</span>
              <span className="px-2 py-0.5 rounded-full bg-[#f37338]/12 text-[#f37338] border border-[#f37338]/30">
                v1.0-beta
              </span>
            </div>
            <p className="m-0 text-[12px] leading-[1.5] text-[var(--text-muted)]">
              {t('apiDocs.wipBody')}{' '}
              <a
                href={`${GITHUB_URL}/issues`}
                target="_blank"
                rel="noreferrer"
                className="text-[#f37338] font-semibold no-underline hover:underline"
              >
                GitHub Issues ↗
              </a>
            </p>
            <Link
              href="/api/keys"
              className="mt-1 inline-flex items-center justify-center h-9 rounded-xl border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[12.5px] font-semibold text-[var(--text-primary)] no-underline hover:border-[#f37338]/50 transition-colors"
            >
              Manage API Keys →
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <article className="flex flex-col gap-6 min-w-0">
        {/* 01 Overview */}
        <section
          id="overview"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6 shadow-[0_14px_40px_-22px_rgba(0,0,0,0.2)]"
        >
          <div className="flex items-center gap-2 text-[11.5px] font-bold tracking-[0.08em] uppercase text-[#f37338] mb-3">
            <span className="w-2 h-2 rounded-full bg-[#f37338]" />
            <span>{t('apiDocs.eyebrow')}</span>
          </div>
          <h1 className="m-0 text-[clamp(30px,4vw,44px)] font-bold tracking-[-0.03em] leading-[1.08] text-[var(--text-primary)]">
            {t('apiDocs.title')}
          </h1>
          <p className="mt-3 mb-6 text-[15.5px] leading-[1.65] text-[var(--text-secondary)] max-w-[70ch]">
            {t('apiDocs.lead')}
          </p>

          {/* Base URL + WS Copy Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
            <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-1">
                  {t('apiDocs.baseUrlLabel')}
                </div>
                <code className="text-[13px] font-semibold text-[var(--text-primary)] break-all">
                  http://localhost:8080/api/v1
                </code>
              </div>
              <CopyButton value="http://localhost:8080/api/v1" />
            </div>

            <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-1">
                  {t('apiDocs.wsUrlLabel')}
                </div>
                <code className="text-[13px] font-semibold text-[var(--text-primary)] break-all">
                  ws://localhost:8080/api/v1/realtime
                </code>
              </div>
              <CopyButton value="ws://localhost:8080/api/v1/realtime" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { k: 'REST + JSON', v: 'Normalized endpoints for regions, vehicles, routes, stops & OTP2 plans.' },
              { k: 'WebSocket Live', v: 'Low-latency incremental vehicle updates scoped to active viewport filters.' },
              { k: 'Global Schema', v: 'One UnifiedVehicle contract across every regional feed adapter worldwide.' },
            ].map((card) => (
              <div
                key={card.k}
                className="rounded-2xl border border-[var(--hairline)] bg-transparent p-4"
              >
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] mb-1">{card.k}</div>
                <p className="m-0 text-[12.5px] leading-[1.5] text-[var(--text-secondary)]">{card.v}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 02 Authentication */}
        <section
          id="authentication"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="02" title={t('apiDocs.h.auth')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-2.5">
            {t('apiDocs.p.authCurrent')}
          </p>
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-5">
            {t('apiDocs.p.authPlanned')}
          </p>

          <div className="rounded-2xl border border-[var(--hairline)] bg-[#0f0f0e] text-[#f3f0ee] overflow-hidden mb-5">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 text-xs font-semibold text-[#9b9690]">
              <span>Planned Header Format</span>
              <CopyButton
                value={`curl "https://api.example.com/api/v1/vehicles?limit=20" -H "Authorization: Bearer is_live_YOUR_API_KEY"`}
              />
            </div>
            <pre className="m-0 p-4 text-[12.5px] leading-[1.65] overflow-x-auto">
              <code>{`# Bearer token (recommended)
curl "https://api.example.com/api/v1/vehicles?limit=20" \\
  -H "Authorization: Bearer is_live_YOUR_API_KEY"

# Or dedicated API key header
curl "https://api.example.com/api/v1/vehicles?region=fi-hsl" \\
  -H "X-API-Key: is_live_YOUR_API_KEY"`}</code>
            </pre>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[var(--hairline)]">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[var(--surface-subtle)] border-b border-[var(--hairline)] text-[11.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-bold">Tier</th>
                  <th className="py-3 px-4 font-bold">Rate Limit</th>
                  <th className="py-3 px-4 font-bold">Access</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-[var(--text-secondary)]">
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">Local Dev</td>
                  <td className="py-3 px-4">Unlimited (localhost)</td>
                  <td className="py-3 px-4">REST + WebSocket + OTP2 Plan</td>
                  <td className="py-3 px-4"><span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-500">Available</span></td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">Sandbox</td>
                  <td className="py-3 px-4">60 req / min</td>
                  <td className="py-3 px-4">Public REST snapshots</td>
                  <td className="py-3 px-4"><span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-500">Planned</span></td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">Pro / Enterprise</td>
                  <td className="py-3 px-4">Custom SLA</td>
                  <td className="py-3 px-4">High-throughput REST + signed WS</td>
                  <td className="py-3 px-4"><span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-500/15 text-[var(--text-muted)]">Roadmap</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 03 Quick Start (Interactive cURL / TS / Python Tabs) */}
        <section
          id="quickstart"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="03" title={t('apiDocs.toc.quickstart', 'Quick Start')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-4">
            Fetch normalized real-time vehicles or compute a multi-modal itinerary in a single request—no per-operator GTFS or MQTT parsing required.
          </p>

          <div className="rounded-2xl border border-[var(--hairline)] bg-[#0f0f0e] text-[#f3f0ee] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-white/10">
              <div className="flex items-center gap-1" role="tablist" aria-label="Code language">
                {(
                  [
                    ['curl', 'cURL'],
                    ['ts', 'TypeScript'],
                    ['python', 'Python'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={codeLang === id}
                    onClick={() => setCodeLang(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border-0 transition-colors ${
                      codeLang === id
                        ? 'bg-[#f37338] text-white'
                        : 'bg-transparent text-[#9b9690] hover:text-slate-100 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <CopyButton value={QUICKSTART_SNIPPETS[codeLang]} />
            </div>
            <pre className="m-0 p-4 text-[12.5px] leading-[1.65] overflow-x-auto">
              <code>{QUICKSTART_SNIPPETS[codeLang]}</code>
            </pre>
          </div>
        </section>

        {/* 04 Endpoints (Postman-style Expandable Reference) */}
        <section
          id="endpoints"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="04" title={t('apiDocs.toc.endpoints', 'REST & WebSocket Endpoints')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-5">
            Click any endpoint to inspect its query parameters and copy a ready-to-run request.
          </p>

          <div className="flex flex-col gap-2.5">
            {ENDPOINTS.map((ep) => {
              const isOpen = openEndpointId === ep.id;
              const isWs = ep.method === 'WS';
              return (
                <div
                  key={ep.id}
                  className={`rounded-2xl border overflow-hidden transition-colors ${
                    isOpen
                      ? 'border-[#f37338]/50 bg-[var(--surface-subtle)]/40'
                      : 'border-[var(--hairline)] hover:border-[#f37338]/30'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenEndpointId((prev) => (prev === ep.id ? null : ep.id))}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 border-0 bg-transparent text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wider shrink-0 ${
                          isWs
                            ? 'bg-violet-500/15 text-violet-400 border border-violet-500/30'
                            : 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                        }`}
                      >
                        {ep.method}
                      </span>
                      <code className="text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                        {ep.path}
                      </code>
                      <span className="text-[12.5px] text-[var(--text-muted)] hidden sm:inline">
                        {ep.summary}
                      </span>
                    </div>
                    <span className="text-[var(--text-muted)] text-sm shrink-0">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>

                  {isOpen ? (
                    <div className="px-4 pb-4 pt-2 border-t border-[var(--hairline)] flex flex-col gap-3">
                      <p className="m-0 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                        {ep.desc}
                      </p>

                      {ep.params.length > 0 ? (
                        <div className="overflow-x-auto rounded-xl border border-[var(--hairline)] bg-[var(--surface-card)]">
                          <table className="w-full text-left border-collapse text-[12.5px]">
                            <thead>
                              <tr className="border-b border-[var(--hairline)] bg-[var(--surface-subtle)] text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                                <th className="py-2 px-3 font-bold">Parameter</th>
                                <th className="py-2 px-3 font-bold">Type</th>
                                <th className="py-2 px-3 font-bold">Description</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--hairline)] text-[var(--text-secondary)]">
                              {ep.params.map((p) => (
                                <tr key={p.name}>
                                  <td className="py-2 px-3 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                                    <code>{p.name}</code>
                                    {p.required ? (
                                      <span className="ml-1.5 text-[10px] font-bold uppercase text-rose-500">
                                        req
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11.5px] text-[var(--text-muted)]">
                                    {p.type}
                                  </td>
                                  <td className="py-2 px-3">{p.desc}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      <div className="rounded-xl border border-[var(--hairline)] bg-[#0f0f0e] text-[#f3f0ee] flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <code className="text-[12px] overflow-x-auto whitespace-nowrap">
                          {ep.example}
                        </code>
                        <CopyButton value={ep.example} />
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* 05 Filtering, Sorting & Pagination */}
        <section
          id="filtering"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="05" title={t('apiDocs.toc.filtering', 'Filtering, Sorting & Pagination')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-4">
            Combine filters to keep payloads small and fast on mobile and embedded clients.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-[var(--hairline)]">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[var(--surface-subtle)] border-b border-[var(--hairline)] text-[11.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-bold">Query Key</th>
                  <th className="py-3 px-4 font-bold">Example</th>
                  <th className="py-3 px-4 font-bold">Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-[var(--text-secondary)]">
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]"><code>modes</code></td>
                  <td className="py-3 px-4"><code>bus,tram,metro</code></td>
                  <td className="py-3 px-4">Include only the specified transport modes.</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]"><code>status</code></td>
                  <td className="py-3 px-4"><code>live</code></td>
                  <td className="py-3 px-4">Filter by freshness: <code>live</code>, <code>stale</code>, or <code>all</code>.</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]"><code>sort / order</code></td>
                  <td className="py-3 px-4"><code>delay / desc</code></td>
                  <td className="py-3 px-4">Sort by <code>delay</code>, <code>speed</code>, or <code>updatedAt</code>.</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-[var(--text-primary)]"><code>limit</code></td>
                  <td className="py-3 px-4"><code>50</code></td>
                  <td className="py-3 px-4">Cap result count per snapshot (max 500).</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 06 Unified Vehicle Schema */}
        <section
          id="schema"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="06" title={t('apiDocs.toc.schema', 'Unified Vehicle Schema')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-4">
            Every upstream feed adapter maps raw operator payloads into one strongly typed Zod schema inside <code>packages/shared-types</code>, including realistic vehicle length and consist metadata for 3D rendering.
          </p>
          <div className="rounded-2xl border border-[var(--hairline)] bg-[#0f0f0e] text-[#f3f0ee] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 text-xs font-semibold text-[#9b9690]">
              <span>UnifiedVehicle (JSON)</span>
              <CopyButton value={VEHICLE_SCHEMA_SAMPLE} />
            </div>
            <pre className="m-0 p-4 text-[12.5px] leading-[1.6] overflow-x-auto">
              <code>{VEHICLE_SCHEMA_SAMPLE}</code>
            </pre>
          </div>
        </section>

        {/* 07 WebSocket Realtime Stream */}
        <section
          id="websocket"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="07" title={t('apiDocs.toc.websocket', 'WebSocket Realtime Stream')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-4">
            Connect directly from your web renderer or WebView to receive batched deltas with zero polling overhead. High-frequency GPS updates stay inside the stream and never pass through React Native <code>postMessage</code>.
          </p>
          <div className="rounded-2xl border border-[var(--hairline)] bg-[#0f0f0e] text-[#f3f0ee] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 text-xs font-semibold text-[#9b9690]">
              <span>Subscribe Frame (JSON)</span>
              <CopyButton value={`{"type":"subscribe","region":"fi-hsl","modes":["bus","tram","metro","train","ferry"]}`} />
            </div>
            <pre className="m-0 p-4 text-[12.5px] leading-[1.65] overflow-x-auto">
              <code>{`// Client -> Server
{
  "type": "subscribe",
  "region": "fi-hsl",
  "modes": ["bus", "tram", "metro", "train", "ferry"]
}

// Server -> Client (batched delta)
{
  "type": "vehicles_batch",
  "region": "fi-hsl",
  "ts": "2026-12-29T20:14:22.000Z",
  "vehicles": [ /* UnifiedVehicle[] */ ],
  "removedIds": []
}`}</code>
            </pre>
          </div>
        </section>

        {/* 08 Freshness, TTL & Errors */}
        <section
          id="freshness"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="08" title={t('apiDocs.toc.freshness', 'Freshness, TTL & Error Codes')} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-500 mb-1">Live</div>
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">Updated within 45s. Rendered at full opacity with smooth interpolation.</p>
            </div>
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-500 mb-1">Stale</div>
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">No update for 45–120s (e.g. tunnel dropout). Gracefully dimmed.</p>
            </div>
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-rose-500 mb-1">Expired</div>
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">Older than 120s. Automatically swept from the active store.</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[var(--hairline)]">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-[var(--surface-subtle)] border-b border-[var(--hairline)] text-[11.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-bold">HTTP Status</th>
                  <th className="py-3 px-4 font-bold">Code</th>
                  <th className="py-3 px-4 font-bold">Meaning</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)] text-[var(--text-secondary)]">
                <tr><td className="py-2.5 px-4 font-bold text-emerald-500">200</td><td className="py-2.5 px-4"><code>OK</code></td><td className="py-2.5 px-4">Request succeeded.</td></tr>
                <tr><td className="py-2.5 px-4 font-bold text-amber-500">400</td><td className="py-2.5 px-4"><code>INVALID_COORDINATES</code></td><td className="py-2.5 px-4">Missing or malformed query parameters.</td></tr>
                <tr><td className="py-2.5 px-4 font-bold text-amber-500">404</td><td className="py-2.5 px-4"><code>VEHICLE_NOT_FOUND</code></td><td className="py-2.5 px-4">Vehicle ID does not exist or has expired.</td></tr>
                <tr><td className="py-2.5 px-4 font-bold text-rose-500">429</td><td className="py-2.5 px-4"><code>RATE_LIMITED</code></td><td className="py-2.5 px-4">Too many requests (planned for hosted tiers).</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 09 Data Sources & Attribution */}
        <section
          id="sources"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="09" title={t('apiDocs.toc.sources', 'Data Sources & Attribution')} />
          <p className="text-[14.5px] leading-[1.65] text-[var(--text-secondary)] mb-3">
            Interscope aggregates open public transit feeds published worldwide (such as GTFS-Realtime, MQTT, SIRI, and OTP2 routing APIs) and preserves upstream license attribution on every vehicle payload. Basemap credits dynamically match the active provider (Mapbox, Google, OpenFreeMap, or OpenStreetMap contributors).
          </p>
          <p className="m-0 text-[13.5px] text-[var(--text-muted)]">
            Interscope is a visualization and exploration platform only—it does not sell tickets or replace official transit operators.
          </p>
        </section>

        {/* 10 Roadmap & Contributing */}
        <section
          id="roadmap"
          className="scroll-mt-24 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-card)] p-5 sm:p-6"
        >
          <SectionHeading num="10" title={t('apiDocs.toc.roadmap', 'Roadmap & Contributing')} />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
            <div className="rounded-2xl border border-emerald-500/30 bg-[var(--surface-subtle)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 mb-1">Phase 1 · Live</div>
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">Normalized REST + WebSocket v1, realistic consists, 6 exclusive basemaps.</p>
            </div>
            <div className="rounded-2xl border border-[#f37338]/35 bg-[var(--surface-subtle)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#f37338] mb-1">Phase 2 · In Progress</div>
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">Global adapter expansion, OTP2 multi-modal routing &amp; mobile apps.</p>
            </div>
            <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--surface-subtle)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Phase 3 · Planned</div>
              <p className="m-0 text-[13px] text-[var(--text-secondary)]">Hosted API keys, rate limiting, OpenAPI 3.1 spec &amp; official TS/Python SDKs.</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#f37338] text-white text-[13.5px] font-semibold no-underline shadow-[0_6px_18px_-6px_rgba(243,115,56,0.5)] hover:bg-[#cf4500] transition-colors"
            >
              Contribute on GitHub ↗
            </a>
            <Link
              href="/api/keys"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[var(--hairline)] bg-[var(--surface-subtle)] text-[var(--text-primary)] text-[13.5px] font-semibold no-underline hover:border-[#f37338]/50 transition-colors"
            >
              Developer API Keys →
            </Link>
          </div>
        </section>
      </article>
    </div>
  );
}
