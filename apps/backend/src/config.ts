export interface AppConfig {
  nodeEnv: string;
  port: number;
  host: string;
  corsOrigin: string;
  mockFeeds: boolean;
  mockVehicleCount: number;
  mockTickIntervalMs: number;
  hslFeedEnabled: boolean;
  hslMqttUrl: string;
  digitransitSubscriptionKey: string;
  vrFeedEnabled: boolean;
  fintrafficBaseUrl: string;
  fintrafficUserAgent: string;
  fintrafficMobilityApiKey: string;
  fintrafficMobilityBaseUrl: string;
  enturClientName: string;
  staleAfterMs: number;
  expiredAfterMs: number;
  regionIdleShutdownMs: number;
  defaultRegion: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const num = (val: string | undefined, fallback: number): number => {
    const parsed = Number(val);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };
  const bool = (val: string | undefined, fallback: boolean): boolean => {
    if (val === undefined || val === '') return fallback;
    return val.toLowerCase() === 'true' || val === '1';
  };

  const str = (val: string | undefined, fallback = ''): string => {
    const trimmed = val?.trim() ?? '';
    if (!trimmed || trimmed.startsWith('INSERT_HERE_')) return fallback;
    return trimmed;
  };

  return {
    nodeEnv: str(env.NODE_ENV, 'development'),
    port: num(env.PORT, 8080),
    host: str(env.HOST, '0.0.0.0'),
    corsOrigin: str(env.CORS_ORIGIN, '*'),
    // Default to real open-data feeds so vehicle coordinates match actual roads, tracks & water.
    // Set MOCK_FEEDS=true explicitly when offline or running isolated tests.
    mockFeeds: bool(env.MOCK_FEEDS, false),
    mockVehicleCount: num(env.MOCK_VEHICLE_COUNT, 80),
    mockTickIntervalMs: num(env.MOCK_TICK_INTERVAL_MS, 1000),
    hslFeedEnabled: bool(env.HSL_FEED_ENABLED, true),
    hslMqttUrl: str(env.DIGITRANSIT_MQTT_URL, 'wss://mqtt.hsl.fi:443/'),
    digitransitSubscriptionKey: str(env.DIGITRANSIT_SUBSCRIPTION_KEY, ''),
    vrFeedEnabled: bool(env.VR_FEED_ENABLED, true),
    fintrafficBaseUrl: str(env.FINNTRAFFIC_BASE_URL, 'https://rata.digitraffic.fi/api/v1'),
    fintrafficUserAgent: str(env.FINNTRAFFIC_USER_AGENT, 'InterscopeTransitTracker/0.1'),
    fintrafficMobilityApiKey: str(env.FINTRAFFIC_MOBILITY_API_KEY, ''),
    fintrafficMobilityBaseUrl: str(
      env.FINTRAFFIC_MOBILITY_BASE_URL,
      'https://mobility-api.mobility-database.fintraffic.fi/gtfs-realtime/v2',
    ),
    enturClientName: str(env.ENTUR_CLIENT_NAME, 'interscope-transittracker'),
    staleAfterMs: num(env.VEHICLE_STALE_AFTER_MS, 45_000),
    expiredAfterMs: num(env.VEHICLE_EXPIRED_AFTER_MS, 120_000),
    regionIdleShutdownMs: num(env.REGION_IDLE_SHUTDOWN_MS, 90_000),
    defaultRegion: str(env.DEFAULT_REGION, 'fi-hsl'),
  };
}
