import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Unified Transit API Documentation | Interscope',
  description: 'REST and WebSocket API reference for normalized real-time public transit data.',
};

export default function ApiDocsPage() {
  return (
    <main className="doc-shell">
      <div className="doc-container">
        <div style={{ marginBottom: 24 }}>
          <Link href="/" className="pill-btn-secondary" style={{ display: 'inline-flex', height: 38 }}>
            ← Back to Live 3D Map
          </Link>
        </div>

        <span className="eyebrow" style={{ marginBottom: 10 }}>
          <span className="eyebrow-dot" />
          DEVELOPER PLATFORM
        </span>
        <h1 style={{ fontSize: 44, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1.08, marginBottom: 12 }}>
          Unified Transit API (v1)
        </h1>
        <p style={{ color: '#565656', marginBottom: 28, maxWidth: 660, fontSize: 16 }}>
          One normalized JSON schema across regional transit feeds (HSL MQTT, Fintraffic Digitraffic
          VR, and future GTFS-RT operators).
        </p>

        <div className="doc-card">
          <h2 style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.02em', marginBottom: 12 }}>
            REST Endpoints
          </h2>
          <pre className="code-block">{`GET /api/v1/health
GET /api/v1/regions?country=FI
GET /api/v1/operators?region=fi-hsl
GET /api/v1/routes?region=fi-hsl&mode=tram
GET /api/v1/stops?region=fi-hsl&q=kamppi
GET /api/v1/vehicles?region=fi-hsl&mode=bus&bbox=24.8,60.1,25.2,60.4
GET /api/v1/vehicles/:id`}</pre>
        </div>

        <div className="doc-card">
          <h2 style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.02em', marginBottom: 12 }}>
            WebSocket Realtime Stream
          </h2>
          <pre className="code-block">{`CONNECT ws://localhost:8080/api/v1/realtime

SEND:
{
  "version": 1,
  "type": "SUBSCRIBE_REGION",
  "region": "fi-hsl",
  "bbox": [24.8, 60.1, 25.2, 60.4],
  "modes": ["bus", "tram"]
}`}</pre>
        </div>
      </div>
    </main>
  );
}
