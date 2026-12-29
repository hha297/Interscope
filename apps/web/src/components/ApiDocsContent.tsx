'use client';

import { useTranslation } from 'react-i18next';
import '@/i18n/config';

const TOC = [
  { id: 'overview', key: 'apiDocs.toc.overview' },
  { id: 'authentication', key: 'apiDocs.toc.authentication' },
  { id: 'quickstart', key: 'apiDocs.toc.quickstart' },
  { id: 'endpoints', key: 'apiDocs.toc.endpoints' },
  { id: 'filtering', key: 'apiDocs.toc.filtering' },
  { id: 'schema', key: 'apiDocs.toc.schema' },
  { id: 'websocket', key: 'apiDocs.toc.websocket' },
  { id: 'freshness', key: 'apiDocs.toc.freshness' },
  { id: 'sources', key: 'apiDocs.toc.sources' },
  { id: 'roadmap', key: 'apiDocs.toc.roadmap' },
] as const;

export function ApiDocsContent() {
  const { t } = useTranslation();

  return (
    <div className="docs-layout">
      <aside className="docs-sidebar" aria-label={t('shell.onThisPage')}>
        <div className="docs-sidebar-card">
          <span className="eyebrow" style={{ marginBottom: 8 }}>
            <span className="eyebrow-dot" />
            {t('shell.onThisPage')}
          </span>
          <nav className="docs-toc">
            {TOC.map((item) => (
              <a key={item.id} href={`#${item.id}`} className="docs-toc-link">
                {t(item.key)}
              </a>
            ))}
          </nav>

          <div className="docs-sidebar-note">
            <strong>{t('apiDocs.wipTitle')}</strong>
            <p>
              {t('apiDocs.wipBody')}{' '}
              <a href="https://github.com/hha297/Interscope/issues" target="_blank" rel="noreferrer">
                GitHub Issues <span className="arrow-up-right" aria-hidden="true">↗</span>
              </a>
              .
            </p>
          </div>
        </div>
      </aside>

      <article className="docs-content">
        <section id="overview" className="docs-section">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            {t('apiDocs.eyebrow')}
          </span>
          <h1 className="docs-h1">{t('apiDocs.title')}</h1>
          <p className="docs-lead">{t('apiDocs.lead')}</p>

          <div className="docs-callout">
            <div>
              <strong>{t('apiDocs.baseUrlLabel')}</strong>
              <div>
                <code>http://localhost:8080/api/v1</code>
              </div>
            </div>
            <div>
              <strong>{t('apiDocs.wsUrlLabel')}</strong>
              <div>
                <code>ws://localhost:8080/api/v1/realtime</code>
              </div>
            </div>
          </div>
        </section>

        <section id="authentication" className="docs-section">
          <h2>{t('apiDocs.h.auth')}</h2>
          <p>{t('apiDocs.p.authCurrent')}</p>
          <p>{t('apiDocs.p.authPlanned')}</p>
          <pre className="code-block">{`# Planned header format (Phase 3)
curl "https://api.example.com/api/v1/vehicles?country=FI&limit=20" \\
  -H "Authorization: Bearer is_live_YOUR_API_KEY"

# Or via dedicated header
curl "https://api.example.com/api/v1/vehicles?region=fi-hsl" \\
  -H "X-API-Key: is_live_YOUR_API_KEY"`}</pre>
        </section>

        <section id="quickstart" className="docs-section">
          <h2>{t('apiDocs.h.quickstart')}</h2>
          <p>{t('apiDocs.p.quickstart')}</p>
          <pre className="code-block">{`# Fetch top 20 delayed live buses or trams in Finland
curl "http://localhost:8080/api/v1/vehicles?country=FI&modes=bus,tram&status=live&sort=delay&order=desc&limit=20"

# Fetch official street/track geometry and ordered stops
curl "http://localhost:8080/api/v1/vehicles/fi-hsl%3Atram%3A4-1/route"`}</pre>
        </section>

        <section id="endpoints" className="docs-section">
          <h2>{t('apiDocs.h.endpoints')}</h2>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>{t('apiDocs.col.method')}</th>
                  <th>{t('apiDocs.col.path')}</th>
                  <th>{t('apiDocs.col.description')}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><code>GET</code></td><td><code>/api/v1/health</code></td><td>Service status, mode, WS count, adapter health.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/regions</code></td><td>Supported countries, regions, cities &amp; live counts.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/operators</code></td><td>Transit authorities &amp; official ticket URLs.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/routes</code></td><td>Active routes derived from live telemetry.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/stops</code></td><td>Searchable reference stops.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/vehicles</code></td><td>Live vehicles with filter, bbox, sort &amp; pagination.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/vehicles/:id</code></td><td>Single normalized vehicle record.</td></tr>
                <tr><td><code>GET</code></td><td><code>/api/v1/vehicles/:id/route</code></td><td>Route polyline &amp; ordered stops.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="filtering" className="docs-section">
          <h2>{t('apiDocs.h.filtering')}</h2>
          <p>{t('apiDocs.p.filtering')}</p>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>{t('apiDocs.col.parameter')}</th>
                  <th>{t('apiDocs.col.endpoints')}</th>
                  <th>{t('apiDocs.col.example')}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><code>country</code></td><td>regions, operators, routes, vehicles</td><td><code>FI</code>, <code>EE</code>, <code>NO</code></td></tr>
                <tr><td><code>region</code></td><td>operators, routes, stops, vehicles</td><td><code>fi-hsl</code>, <code>fi-oulu</code>, <code>fi-rail</code>, <code>no-bergen</code></td></tr>
                <tr><td><code>city</code></td><td>vehicles</td><td><code>helsinki</code>, <code>oulu</code>, <code>bergen</code></td></tr>
                <tr><td><code>mode</code> / <code>modes</code></td><td>routes, vehicles</td><td><code>bus,tram,metro,train,ferry</code></td></tr>
                <tr><td><code>status</code></td><td>vehicles</td><td><code>live</code> | <code>delayed</code> | <code>stale</code> | <code>offline</code></td></tr>
                <tr><td><code>bbox</code></td><td>vehicles</td><td><code>minLon,minLat,maxLon,maxLat</code></td></tr>
                <tr><td><code>q</code></td><td>regions, routes, stops, vehicles</td><td>Free-text search</td></tr>
                <tr><td><code>sort</code> &amp; <code>order</code></td><td>vehicles, routes, regions</td><td><code>route|speed|delay|updated</code> · <code>asc|desc</code></td></tr>
                <tr><td><code>offset</code> &amp; <code>limit</code></td><td>vehicles, routes</td><td><code>{`{ total, count, offset, limit, hasMore }`}</code></td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="schema" className="docs-section">
          <h2>{t('apiDocs.h.schema')}</h2>
          <p>{t('apiDocs.p.schema')}</p>
          <pre className="code-block">{`{
  "id": "fi-hsl:tram:4-1",
  "region": "fi-hsl",
  "country": "FI",
  "city": "Helsinki",
  "operator": "HSL",
  "mode": "tram",
  "route": "4",
  "position": { "lat": 60.1699, "lon": 24.9384, "bearing": 342, "speedMs": 7.4, "snapped": false, "level": "surface" },
  "delaySeconds": 18,
  "asset": { "modelType": "tram_module", "liveryId": "helsinki_hsl_tram" },
  "status": "live"
}`}</pre>
        </section>

        <section id="websocket" className="docs-section">
          <h2>{t('apiDocs.h.websocket')}</h2>
          <p>{t('apiDocs.p.websocket')}</p>
          <pre className="code-block">{`{ "version": 1, "type": "SUBSCRIBE_REGION", "region": "fi-hsl", "bbox": [24.8, 60.1, 25.2, 60.4], "modes": ["bus", "tram"] }`}</pre>
        </section>

        <section id="freshness" className="docs-section">
          <h2>{t('apiDocs.h.freshness')}</h2>
          <p>{t('apiDocs.p.freshness')}</p>
          <ul className="docs-list">
            <li><strong><code>live</code></strong> — &lt;= <code>30s</code></li>
            <li><strong><code>delayed</code></strong> — live with significant delay</li>
            <li><strong><code>stale</code></strong> — silent &gt; <code>30s</code></li>
            <li><strong><code>offline</code></strong> — expired &gt; <code>90s</code></li>
          </ul>
        </section>

        <section id="sources" className="docs-section">
          <h2>{t('apiDocs.h.sources')}</h2>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>{t('apiDocs.col.region')}</th>
                  <th>{t('apiDocs.col.adapter')}</th>
                  <th>{t('apiDocs.col.license')}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>Finland — Helsinki (<code>fi-hsl</code>)</td><td>HSL HFP v2 MQTT + Digitransit GTFS v2</td><td>CC BY 4.0</td></tr>
                <tr><td>Finland — 16 Waltti Cities</td><td>Digitransit Waltti GTFS-RT MQTT</td><td>CC BY 4.0</td></tr>
                <tr><td>Finland — Tampere / Turku</td><td>ITS Factory / Föli SIRI-VM</td><td>CC BY 4.0</td></tr>
                <tr><td>Finland — Rail (<code>fi-rail</code>)</td><td>Fintraffic Digitraffic + Finland GTFS v2</td><td>CC BY 4.0</td></tr>
                <tr><td>Estonia — Tallinn (<code>ee-tallinn</code>)</td><td>Tallinna Transport GPS + Viro GTFS</td><td>Open data</td></tr>
                <tr><td>Norway — Bergen, Trondheim, Stavanger, Oslo</td><td>Entur Realtime v2 + Journey Planner v3</td><td>NLOD</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="roadmap" className="docs-section">
          <h2>{t('apiDocs.h.roadmap')}</h2>
          <p>
            {t('apiDocs.p.contributing')}{' '}
            <a
              href="https://github.com/hha297/Interscope"
              target="_blank"
              rel="noreferrer"
              style={{ color: '#007AC9', fontWeight: 600 }}
            >
              github.com/hha297/Interscope <span className="arrow-up-right" aria-hidden="true">↗</span>
            </a>
            .
          </p>
        </section>
      </article>
    </div>
  );
}
