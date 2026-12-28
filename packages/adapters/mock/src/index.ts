import {
  computeBearing,
  haversineDistanceMeters,
  type AdapterHealth,
  type TransitAdapter,
  type TransportMode,
  type UnifiedVehicle,
  type VehicleModelType,
} from '@interscope/shared-types';

interface CorridorSpec {
  id: string;
  mode: TransportMode;
  operator: string;
  route: string;
  headsignA: string;
  headsignB: string;
  modelType: VehicleModelType;
  liveryId: string;
  speedMs: number;
  count: number;
  waypoints: ReadonlyArray<readonly [number, number]>; // [lat, lon]
}

// Real Helsinki/Vantaa/Espoo transit corridors aligned to streets, bridges, rails, and ferry channel
const HELSINKI_CORRIDORS: readonly CorridorSpec[] = [
  {
    id: 'hsl-tram-4',
    mode: 'tram',
    operator: 'HSL',
    route: '4',
    headsignA: 'Munkkiniemi',
    headsignB: 'Katajanokka',
    modelType: 'tram_module',
    liveryId: 'helsinki_hsl_tram',
    speedMs: 7.2,
    count: 6,
    waypoints: [
      [60.1672, 24.9688], // Katajanokka
      [60.1682, 24.9606], // Kruunuvuorenkatu
      [60.1688, 24.9554], // Katajanokan silta
      [60.1689, 24.9498], // Aleksanterinkatu E
      [60.1689, 24.9445], // Senaatintori
      [60.1686, 24.9403], // Kolmen sepän patsas
      [60.1704, 24.9374], // Mannerheimintie / Lasipalatsi
      [60.1743, 24.9341], // Musiikkitalo
      [60.1784, 24.9301], // Kansallismuseo
      [60.1835, 24.9250], // Ooppera
      [60.1895, 24.9182], // Töölön tulli
      [60.1955, 24.9010], // Paciuksenkatu
      [60.1978, 24.8772], // Munkkiniemi
    ],
  },
  {
    id: 'hsl-tram-7',
    mode: 'tram',
    operator: 'HSL',
    route: '7',
    headsignA: 'Pasila',
    headsignB: 'Länsiterminaali',
    modelType: 'tram_module',
    liveryId: 'helsinki_hsl_tram',
    speedMs: 6.8,
    count: 5,
    waypoints: [
      [60.1496, 24.9165], // Länsiterminaali
      [60.1558, 24.9195], // Tyynenmerenkatu
      [60.1636, 24.9235], // Ruoholahti / Mechelininkatu
      [60.1687, 24.9328], // Kamppi
      [60.1703, 24.9380], // Simonkatu / Sokos
      [60.1703, 24.9418], // Kaivokatu (Rautatientori)
      [60.1726, 24.9465], // Kaisaniemenkatu
      [60.1768, 24.9496], // Pitkäsilta bridge
      [60.1795, 24.9502], // Hakaniemi
      [60.1840, 24.9562], // Hämeentie S
      [60.1879, 24.9610], // Sörnäinen (Kurvi)
      [60.1945, 24.9548], // Mäkelänkatu
      [60.1987, 24.9336], // Pasila
    ],
  },
  {
    id: 'hsl-bus-600',
    mode: 'bus',
    operator: 'HSL',
    route: '600',
    headsignA: 'Lentoasema',
    headsignB: 'Rautatientori',
    modelType: 'bus_articulated',
    liveryId: 'helsinki_hsl_trunk',
    speedMs: 12.8,
    count: 6,
    waypoints: [
      [60.1712, 24.9445], // Rautatientori
      [60.1731, 24.9472], // Kaisaniemenkatu
      [60.1768, 24.9496], // Pitkäsilta bridge
      [60.1798, 24.9504], // Siltasaarenkatu / Hakaniemi
      [60.1842, 24.9562], // Hämeentie
      [60.1882, 24.9608], // Kurvi
      [60.1930, 24.9562], // Mäkelänkatu S
      [60.2035, 24.9505], // Mäkelänkatu N
      [60.2145, 24.9490], // Käpylä / Tuusulanväylä
      [60.2360, 24.9585], // Pakila
      [60.2643, 24.9628], // Tammisto
      [60.2921, 24.9642], // Aviapolis
      [60.3159, 24.9682], // Helsinki-Vantaa Airport
    ],
  },
  {
    id: 'hsl-bus-550',
    mode: 'bus',
    operator: 'HSL',
    route: '550',
    headsignA: 'Itäkeskus',
    headsignB: 'Keilaniemi',
    modelType: 'bus_articulated',
    liveryId: 'helsinki_hsl_trunk',
    speedMs: 11.5,
    count: 6,
    waypoints: [
      [60.1762, 24.8321], // Keilaniemi
      [60.1852, 24.8286], // Otaniemi
      [60.1945, 24.8559], // Leppävaara S
      [60.2141, 24.8923], // Pitäjänmäki
      [60.2238, 24.9482], // Maunula
      [60.2256, 25.0124], // Viikki
      [60.2111, 25.0772], // Itäkeskus
    ],
  },
  {
    id: 'hsl-bus-20',
    mode: 'bus',
    operator: 'HSL',
    route: '20',
    headsignA: 'Munkkivuori',
    headsignB: 'Eira',
    modelType: 'bus_standard',
    liveryId: 'helsinki_hsl_bus',
    speedMs: 8.8,
    count: 5,
    waypoints: [
      [60.1566, 24.9378], // Eira
      [60.1618, 24.9345], // Punavuori
      [60.1660, 24.9295], // Fredrikinkatu / Kamppi S
      [60.1695, 24.9245], // Runeberginkatu
      [60.1755, 24.9225], // Töölö
      [60.1830, 24.9188], // Topeliuksenkatu
      [60.1920, 24.9060], // Meilahti
      [60.2054, 24.8758], // Munkkivuori
    ],
  },
  {
    id: 'hsl-metro-m1',
    mode: 'metro',
    operator: 'HSL',
    route: 'M1',
    headsignA: 'Vuosaari',
    headsignB: 'Kivenlahti',
    modelType: 'metro_car',
    liveryId: 'helsinki_hsl_metro',
    speedMs: 17.5,
    count: 5,
    waypoints: [
      [60.1516, 24.6295], // Kivenlahti
      [60.1621, 24.7383], // Matinkylä
      [60.1764, 24.8051], // Tapiola
      [60.1632, 24.9154], // Ruoholahti
      [60.1689, 24.9324], // Kamppi
      [60.1704, 24.9414], // Rautatientori
      [60.1795, 24.9502], // Hakaniemi
      [60.1872, 24.9621], // Sörnäinen
      [60.1876, 24.9776], // Kalasatama
      [60.1890, 25.0085], // Kulosaari bridge
      [60.1942, 25.0335], // Herttoniemi
      [60.2108, 25.0794], // Itäkeskus
      [60.2072, 25.1445], // Vuosaari
    ],
  },
  {
    id: 'vr-train-ic24',
    mode: 'train',
    operator: 'VR',
    route: 'IC24',
    headsignA: 'Tampere',
    headsignB: 'Helsinki',
    modelType: 'train_car',
    liveryId: 'finland_vr_train',
    speedMs: 22.0,
    count: 3,
    waypoints: [
      [60.1726, 24.9414], // Helsinki Central Station platforms
      [60.1778, 24.9408], // Kaisaniemi rail bridge
      [60.1835, 24.9380], // Linnunlaulu rail cut
      [60.1920, 24.9355], // Alppila rail corridor
      [60.1986, 24.9336], // Pasila station
      [60.2196, 24.9466], // Käpylä
      [60.2292, 24.9675], // Oulunkylä
      [60.2518, 25.0108], // Malmi
      [60.2923, 25.0445], // Tikkurila
    ],
  },
  {
    id: 'vr-train-p',
    mode: 'train',
    operator: 'HSL',
    route: 'P',
    headsignA: 'Lentoasema',
    headsignB: 'Helsinki',
    modelType: 'train_car',
    liveryId: 'helsinki_hsl_train',
    speedMs: 19.0,
    count: 3,
    waypoints: [
      [60.1726, 24.9405], // Helsinki Central Station
      [60.1835, 24.9374], // Linnunlaulu
      [60.1986, 24.9332], // Pasila
      [60.2060, 24.9175], // Ilmala
      [60.2178, 24.8920], // Huopalahti
      [60.2586, 24.8535], // Myyrmäki
      [60.2896, 24.8781], // Kivistö
      [60.3156, 24.9685], // Lentoasema
    ],
  },
  {
    id: 'hsl-ferry-suom',
    mode: 'ferry',
    operator: 'HSL',
    route: 'F1',
    headsignA: 'Suomenlinna',
    headsignB: 'Kauppatori',
    modelType: 'ferry',
    liveryId: 'helsinki_hsl_ferry',
    speedMs: 5.5,
    count: 2,
    waypoints: [
      [60.1666, 24.9562], // Kauppatori ferry pier (water)
      [60.1632, 24.9648], // Eteläsatama channel
      [60.1565, 24.9742], // Kruunuvuorenselkä channel
      [60.1489, 24.9835], // Suomenlinna pier
    ],
  },
];

interface SimulatedVehicleState {
  id: string;
  corridor: CorridorSpec;
  segmentIndex: number;
  segmentProgress: number;
  direction: 1 | -1;
  delaySeconds: number;
  speedMs: number;
  totalLengthMeters: number;
  segmentLengths: number[];
}

export interface MockTransitAdapterOptions {
  region?: string;
  tickIntervalMs?: number;
  seed?: number;
  maxVehicles?: number;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function computeSegmentLengths(waypoints: ReadonlyArray<readonly [number, number]>): number[] {
  const lengths: number[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    lengths.push(Math.max(1, haversineDistanceMeters(a[0], a[1], b[0], b[1])));
  }
  return lengths;
}

export class MockTransitAdapter implements TransitAdapter {
  readonly id = 'mock-fi-hsl';
  readonly region: string;
  private readonly tickIntervalMs: number;
  private readonly rand: () => number;
  private readonly maxVehicles: number;
  private states: SimulatedVehicleState[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt: string | null = null;
  private connected = false;
  private updateHandler: ((vehicles: UnifiedVehicle[]) => void) | null = null;

  constructor(options: MockTransitAdapterOptions = {}) {
    this.region = options.region ?? 'fi-hsl';
    this.tickIntervalMs = options.tickIntervalMs ?? 1000;
    this.rand = createPrng(options.seed ?? 20261228);
    this.maxVehicles = options.maxVehicles ?? 80;
    this.initializeVehicles();
  }

  private initializeVehicles(): void {
    this.states = [];
    let counter = 1;
    for (const corridor of HELSINKI_CORRIDORS) {
      const segmentLengths = computeSegmentLengths(corridor.waypoints);
      const totalLengthMeters = segmentLengths.reduce((acc, v) => acc + v, 0);
      for (let i = 0; i < corridor.count; i++) {
        if (this.states.length >= this.maxVehicles) return;
        const frac = (i + this.rand() * 0.4) / corridor.count;
        let dist = frac * totalLengthMeters;
        let segIdx = 0;
        while (segIdx < segmentLengths.length - 1 && dist > segmentLengths[segIdx]!) {
          dist -= segmentLengths[segIdx]!;
          segIdx++;
        }
        const segLen = segmentLengths[segIdx] ?? 1;
        const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
        const delayRoll = this.rand();
        const delaySeconds =
          delayRoll > 0.85 ? Math.round(180 + this.rand() * 240) : Math.round((this.rand() - 0.3) * 90);

        this.states.push({
          id: `${this.region}:${corridor.mode}:${corridor.route}-${counter++}`,
          corridor,
          segmentIndex: segIdx,
          segmentProgress: Math.max(0, Math.min(1, dist / segLen)),
          direction,
          delaySeconds,
          speedMs: corridor.speedMs * (0.88 + this.rand() * 0.24),
          totalLengthMeters,
          segmentLengths,
        });
      }
    }
  }

  onUpdate(handler: (vehicles: UnifiedVehicle[]) => void): void {
    this.updateHandler = handler;
  }

  async connect(): Promise<void> {
    if (this.connected) return;
    this.connected = true;
    this.lastTickAt = new Date().toISOString();
    this.timer = setInterval(() => {
      const updated = this.step(this.tickIntervalMs / 1000);
      this.updateHandler?.(updated);
    }, this.tickIntervalMs);
    (this.timer as { unref?: () => void }).unref?.();
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Advance the deterministic simulation by `dtSeconds` and return normalized vehicles.
   */
  step(dtSeconds: number, nowIso?: string): UnifiedVehicle[] {
    const timestamp = nowIso ?? new Date().toISOString();
    this.lastTickAt = timestamp;

    return this.states.map((s) => {
      const segCount = s.segmentLengths.length;
      const moveMeters = s.speedMs * Math.max(0, dtSeconds);
      let segLen = s.segmentLengths[s.segmentIndex] ?? 1;
      s.segmentProgress += (moveMeters / segLen) * s.direction;

      while (s.segmentProgress > 1 || s.segmentProgress < 0) {
        if (s.segmentProgress > 1) {
          if (s.segmentIndex < segCount - 1) {
            const overshoot = (s.segmentProgress - 1) * segLen;
            s.segmentIndex++;
            segLen = s.segmentLengths[s.segmentIndex] ?? 1;
            s.segmentProgress = overshoot / segLen;
          } else {
            s.direction = -1;
            s.segmentProgress = 1 - (s.segmentProgress - 1);
          }
        } else {
          if (s.segmentIndex > 0) {
            const overshoot = -s.segmentProgress * segLen;
            s.segmentIndex--;
            segLen = s.segmentLengths[s.segmentIndex] ?? 1;
            s.segmentProgress = 1 - overshoot / segLen;
          } else {
            s.direction = 1;
            s.segmentProgress = -s.segmentProgress;
          }
        }
      }

      return this.toUnifiedVehicle(s, timestamp);
    });
  }

  private toUnifiedVehicle(s: SimulatedVehicleState, timestamp: string): UnifiedVehicle {
    const wpA = s.corridor.waypoints[s.segmentIndex]!;
    const wpB = s.corridor.waypoints[s.segmentIndex + 1]!;
    const t = Math.max(0, Math.min(1, s.segmentProgress));
    const lat = wpA[0] + (wpB[0] - wpA[0]) * t;
    const lon = wpA[1] + (wpB[1] - wpA[1]) * t;
    const bearing =
      s.direction === 1
        ? computeBearing(wpA[0], wpA[1], wpB[0], wpB[1])
        : computeBearing(wpB[0], wpB[1], wpA[0], wpA[1]);

    return {
      id: s.id,
      sourceId: s.id,
      region: this.region,
      country: 'FI',
      city: 'Helsinki',
      operator: s.corridor.operator,
      mode: s.corridor.mode,
      route: s.corridor.route,
      headsign: s.direction === 1 ? s.corridor.headsignA : s.corridor.headsignB,
      position: {
        lat,
        lon,
        bearing,
        speedMs: Number(s.speedMs.toFixed(1)),
        snapped: true,
        level:
          s.corridor.mode === 'metro' && lon < 24.972
            ? 'underground'
            : 'surface',
      },
      delaySeconds: s.delaySeconds,
      asset: {
        modelType: s.corridor.modelType,
        liveryId: s.corridor.liveryId,
      },
      timestamp,
      lastSeen: timestamp,
      status: s.delaySeconds >= 180 ? 'delayed' : 'live',
      attribution: {
        source: 'Simulated Helsinki Mock Feed (Development Only)',
        license: 'MIT',
      },
    };
  }

  async getVehicles(): Promise<UnifiedVehicle[]> {
    const now = this.lastTickAt ?? new Date().toISOString();
    return this.states.map((s) => this.toUnifiedVehicle(s, now));
  }

  async healthCheck(): Promise<AdapterHealth> {
    return {
      id: this.id,
      region: this.region,
      status: this.connected ? 'healthy' : 'disabled',
      connected: this.connected,
      vehicleCount: this.states.length,
      lastMessageAt: this.lastTickAt,
      lastError: null,
      latencyMs: 0,
    };
  }
}
