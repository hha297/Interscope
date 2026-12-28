import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

/**
 * Load variables from the workspace root `.env` (or local `.env`) without overriding
 * values already provided via the shell environment.
 */
function loadDotEnv(): void {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '..', '..', '.env'),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    const content = readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

async function main() {
  loadDotEnv();
  const config = loadConfig();
  const { app, regions, shutdown } = await createServer(config);
  await app.listen({ port: config.port, host: config.host });

  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'Interscope backend started',
      port: config.port,
      host: config.host,
      mockFeeds: config.mockFeeds,
      defaultRegion: config.defaultRegion,
      digitransitConfigured: Boolean(config.digitransitSubscriptionKey),
      adapters: regions.getActiveAdapterIds(),
    }),
  );

  const onSignal = async (signal: string) => {
    console.log(JSON.stringify({ level: 'info', msg: `Received ${signal}, shutting down` }));
    await shutdown();
    process.exit(0);
  };

  process.on('SIGINT', () => void onSignal('SIGINT'));
  process.on('SIGTERM', () => void onSignal('SIGTERM'));
}

main().catch((err) => {
  console.error(JSON.stringify({ level: 'error', msg: 'Backend failed to start', err: String(err) }));
  process.exit(1);
});
