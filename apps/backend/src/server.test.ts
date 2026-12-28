import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { MockTransitAdapter } from '@interscope/adapter-mock';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

describe('backend REST & WebSocket integration', () => {
  it('serves health, regions, vehicles, and filtered WebSocket snapshots', async () => {
    const config = loadConfig({ MOCK_FEEDS: 'true', PORT: '0' });
    const mock = new MockTransitAdapter({ tickIntervalMs: 60_000, maxVehicles: 25 });
    const { app, shutdown } = await createServer(config, [mock]);

    try {
      await app.listen({ port: 0, host: '127.0.0.1' });
      const addr = app.server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;

      const healthRes = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      expect(healthRes.status).toBe(200);
      const health = (await healthRes.json()) as { status: string; vehicleCount: number };
      expect(health.status).toBe('ok');
      expect(health.vehicleCount).toBe(25);

      const regionsRes = await fetch(`http://127.0.0.1:${port}/api/v1/regions?q=tampere`);
      expect(regionsRes.status).toBe(200);
      const regionsJson = (await regionsRes.json()) as {
        regions: Array<{ id: string; countryName: string }>;
      };
      expect(regionsJson.regions.some((r) => r.id === 'fi-tampere')).toBe(true);
      expect(regionsJson.regions[0]?.countryName).toBe('Finland');

      const badBbox = await fetch(`http://127.0.0.1:${port}/api/v1/vehicles?bbox=25,60,24,61`);
      expect(badBbox.status).toBe(400);

      const tramsRes = await fetch(`http://127.0.0.1:${port}/api/v1/vehicles?mode=tram`);
      const trams = (await tramsRes.json()) as { vehicles: Array<{ mode: string }> };
      expect(trams.vehicles.length).toBeGreaterThan(0);
      expect(trams.vehicles.every((v) => v.mode === 'tram')).toBe(true);

      // WebSocket subscription test
      const snapshot = await new Promise<{ type: string; vehicles: Array<{ mode: string }> }>(
        (resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/realtime`);
          ws.on('open', () => {
            ws.send(
              JSON.stringify({
                type: 'SUBSCRIBE_REGION',
                region: 'fi-hsl',
                modes: ['tram'],
              }),
            );
          });
          ws.on('message', (data) => {
            const msg = JSON.parse(data.toString('utf8')) as {
              type: string;
              vehicles: Array<{ mode: string }>;
            };
            ws.close();
            resolve(msg);
          });
          ws.on('error', reject);
        },
      );

      expect(snapshot.type).toBe('SNAPSHOT');
      expect(snapshot.vehicles.length).toBeGreaterThan(0);
      expect(snapshot.vehicles.every((v) => v.mode === 'tram')).toBe(true);
    } finally {
      await shutdown();
    }
  });
});
