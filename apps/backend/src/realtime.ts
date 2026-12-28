import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage, Server } from 'node:http';
import {
  ClientWsMessageSchema,
  WS_PROTOCOL_VERSION,
  isPointInBBox,
  type BBox,
  type RegionRuntimeStatus,
  type ServerWsMessage,
  type TransportMode,
  type UnifiedVehicle,
} from '@interscope/shared-types';
import type { VehicleStore } from './store.js';

interface ClientSubscription {
  region: string;
  bbox?: BBox;
  modes?: Set<TransportMode>;
}

interface ConnectedClient {
  socket: WebSocket;
  sub: ClientSubscription | null;
  alive: boolean;
}

export interface RealtimeGatewayHooks {
  onSubscribe?: (regionId: string) => Promise<void> | void;
  onUnsubscribe?: (regionId: string) => void;
}

export class RealtimeGateway {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<ConnectedClient>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    server: Server,
    private readonly store: VehicleStore,
    path = '/api/v1/realtime',
    private readonly hooks: RealtimeGatewayHooks = {},
  ) {
    this.wss = new WebSocketServer({ server, path });
    this.wss.on('connection', (socket: WebSocket, _req: IncomingMessage) => {
      this.handleConnection(socket);
    });

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.alive) {
          this.detachSubscription(client);
          client.socket.terminate();
          this.clients.delete(client);
          continue;
        }
        client.alive = false;
        client.socket.ping();
      }
    }, 30_000);
    (this.heartbeatTimer as { unref?: () => void }).unref?.();
  }

  get connectionCount(): number {
    return this.clients.size;
  }

  private handleConnection(socket: WebSocket): void {
    const client: ConnectedClient = { socket, sub: null, alive: true };
    this.clients.add(client);

    socket.on('pong', () => {
      client.alive = true;
    });

    socket.on('message', (raw) => {
      this.handleMessage(client, raw.toString('utf8'));
    });

    socket.on('close', () => {
      this.detachSubscription(client);
      this.clients.delete(client);
    });

    socket.on('error', () => {
      this.detachSubscription(client);
      this.clients.delete(client);
    });
  }

  private detachSubscription(client: ConnectedClient): void {
    if (client.sub) {
      const prevRegion = client.sub.region;
      client.sub = null;
      this.hooks.onUnsubscribe?.(prevRegion);
    }
  }

  private handleMessage(client: ConnectedClient, rawText: string): void {
    let json: unknown;
    try {
      json = JSON.parse(rawText);
    } catch {
      this.send(client.socket, {
        version: WS_PROTOCOL_VERSION,
        type: 'ERROR',
        code: 'INVALID_JSON',
        message: 'Message must be valid JSON.',
      });
      return;
    }

    const parsed = ClientWsMessageSchema.safeParse(json);
    if (!parsed.success) {
      this.send(client.socket, {
        version: WS_PROTOCOL_VERSION,
        type: 'ERROR',
        code: 'INVALID_MESSAGE',
        message: parsed.error.issues[0]?.message ?? 'Invalid message payload.',
      });
      return;
    }

    const msg = parsed.data;
    if (msg.type === 'PING') {
      this.send(client.socket, {
        version: WS_PROTOCOL_VERSION,
        type: 'PONG',
        ts: msg.ts,
        serverTime: new Date().toISOString(),
      });
      return;
    }

    if (msg.type === 'UNSUBSCRIBE') {
      this.detachSubscription(client);
      return;
    }

    // SUBSCRIBE_REGION
    const prevRegion = client.sub?.region;
    if (prevRegion && prevRegion !== msg.region) {
      this.hooks.onUnsubscribe?.(prevRegion);
    }

    client.sub = {
      region: msg.region,
      bbox: msg.bbox,
      modes: msg.modes && msg.modes.length > 0 ? new Set(msg.modes) : undefined,
    };

    const sendSnapshot = () => {
      if (!client.sub || client.sub.region !== msg.region) return;
      const snapshot = this.store
        .query({
          region: msg.region,
          bbox: msg.bbox,
          limit: 2500,
        })
        .filter((v) => !client.sub?.modes || client.sub.modes.has(v.mode));

      this.send(client.socket, {
        version: WS_PROTOCOL_VERSION,
        type: 'SNAPSHOT',
        region: msg.region,
        vehicles: snapshot,
        serverTime: new Date().toISOString(),
      });
    };

    if (prevRegion !== msg.region && this.hooks.onSubscribe) {
      // Trigger on-demand start; send whatever is cached immediately, then send full snapshot once ready
      const maybePromise = this.hooks.onSubscribe(msg.region);
      sendSnapshot();
      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        void (maybePromise as Promise<void>).then(() => sendSnapshot());
      }
    } else {
      sendSnapshot();
    }
  }

  broadcastBatch(region: string, upserts: UnifiedVehicle[], removed: string[]): void {
    if (upserts.length === 0 && removed.length === 0) return;
    const serverTime = new Date().toISOString();

    for (const client of this.clients) {
      const sub = client.sub;
      if (!sub || sub.region !== region || client.socket.readyState !== WebSocket.OPEN) continue;

      // Filter upserts per client viewport/modes
      const matching =
        !sub.bbox && !sub.modes
          ? upserts
          : upserts.filter((v) => this.matches(sub, v));

      if (matching.length === 0 && removed.length === 0) continue;

      const msg: ServerWsMessage = {
        version: WS_PROTOCOL_VERSION,
        type: 'VEHICLES_BATCH',
        region,
        upserts: matching,
        removed,
        serverTime,
      };
      client.socket.send(JSON.stringify(msg));
    }
  }

  broadcastRegionStatus(region: string, status: RegionRuntimeStatus): void {
    const vehicleCount = this.store.count(region);
    const msg: ServerWsMessage = {
      version: WS_PROTOCOL_VERSION,
      type: 'REGION_STATUS_CHANGED',
      region,
      active: status === 'active',
      status,
      vehicleCount,
    };
    const serialized = JSON.stringify(msg);
    for (const client of this.clients) {
      if (client.sub?.region === region && client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(serialized);
      }
    }
  }

  private matches(sub: ClientSubscription, vehicle: UnifiedVehicle): boolean {
    if (sub.region !== vehicle.region) return false;
    if (sub.modes && !sub.modes.has(vehicle.mode)) return false;
    if (sub.bbox && !isPointInBBox(vehicle.position.lat, vehicle.position.lon, sub.bbox)) {
      return false;
    }
    return true;
  }

  private send(socket: WebSocket, msg: ServerWsMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(msg));
    }
  }

  close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients) {
      this.detachSubscription(client);
      client.socket.close();
    }
    this.clients.clear();
    return new Promise((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
