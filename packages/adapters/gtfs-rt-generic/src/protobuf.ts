export interface DecodedVehiclePosition {
  entityId: string;
  tripId?: string;
  routeId?: string;
  directionId?: number;
  vehicleId?: string;
  vehicleLabel?: string;
  stopId?: string;
  lat: number | null;
  lon: number | null;
  bearing: number | null;
  speedMs: number | null;
  timestampSeconds: number | null;
}

export interface DecodedFeedMessage {
  headerTimestampSeconds: number | null;
  vehicles: DecodedVehiclePosition[];
}

class ProtoReader {
  private pos = 0;
  private readonly view: DataView;

  constructor(private readonly buf: Uint8Array) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  eof(): boolean {
    return this.pos >= this.buf.length;
  }

  readVarint(): bigint {
    let result = 0n;
    let shift = 0n;
    while (this.pos < this.buf.length) {
      const byte = this.buf[this.pos++]!;
      result |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result;
      shift += 7n;
      if (shift > 70n) throw new Error('Protobuf varint overflow');
    }
    throw new Error('Truncated protobuf varint');
  }

  readBytes(): Uint8Array {
    const len = Number(this.readVarint());
    if (len < 0 || this.pos + len > this.buf.length) {
      throw new Error('Truncated protobuf length-delimited field');
    }
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }

  readString(): string {
    return new TextDecoder().decode(this.readBytes());
  }

  readFloat(): number {
    if (this.pos + 4 > this.buf.length) throw new Error('Truncated protobuf float');
    const val = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return val;
  }

  skip(wireType: number): void {
    switch (wireType) {
      case 0:
        this.readVarint();
        return;
      case 1:
        if (this.pos + 8 > this.buf.length) throw new Error('Truncated protobuf 64-bit field');
        this.pos += 8;
        return;
      case 2:
        this.readBytes();
        return;
      case 5:
        if (this.pos + 4 > this.buf.length) throw new Error('Truncated protobuf 32-bit field');
        this.pos += 4;
        return;
      default:
        throw new Error(`Unsupported protobuf wire type: ${wireType}`);
    }
  }
}

function decodeFeedHeader(bytes: Uint8Array): { timestampSeconds: number | null } {
  const r = new ProtoReader(bytes);
  let timestampSeconds: number | null = null;
  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 3 && wire === 0) timestampSeconds = Number(r.readVarint());
    else r.skip(wire);
  }
  return { timestampSeconds };
}

function decodeTripDescriptor(bytes: Uint8Array): {
  tripId?: string;
  routeId?: string;
  directionId?: number;
} {
  const r = new ProtoReader(bytes);
  const out: { tripId?: string; routeId?: string; directionId?: number } = {};
  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) out.tripId = r.readString();
    else if (field === 5 && wire === 2) out.routeId = r.readString();
    else if (field === 6 && wire === 0) out.directionId = Number(r.readVarint());
    else r.skip(wire);
  }
  return out;
}

function decodePosition(bytes: Uint8Array): {
  lat: number | null;
  lon: number | null;
  bearing: number | null;
  speedMs: number | null;
} {
  const r = new ProtoReader(bytes);
  let lat: number | null = null;
  let lon: number | null = null;
  let bearing: number | null = null;
  let speedMs: number | null = null;

  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 5) lat = r.readFloat();
    else if (field === 2 && wire === 5) lon = r.readFloat();
    else if (field === 3 && wire === 5) bearing = r.readFloat();
    else if (field === 5 && wire === 5) speedMs = r.readFloat();
    else r.skip(wire);
  }
  return { lat, lon, bearing, speedMs };
}

function decodeVehicleDescriptor(bytes: Uint8Array): { id?: string; label?: string } {
  const r = new ProtoReader(bytes);
  const out: { id?: string; label?: string } = {};
  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) out.id = r.readString();
    else if (field === 2 && wire === 2) out.label = r.readString();
    else r.skip(wire);
  }
  return out;
}

function decodeVehiclePosition(entityId: string, bytes: Uint8Array): DecodedVehiclePosition {
  const r = new ProtoReader(bytes);
  const out: DecodedVehiclePosition = {
    entityId,
    lat: null,
    lon: null,
    bearing: null,
    speedMs: null,
    timestampSeconds: null,
  };

  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) {
      const trip = decodeTripDescriptor(r.readBytes());
      out.tripId = trip.tripId;
      out.routeId = trip.routeId;
      out.directionId = trip.directionId;
    } else if (field === 2 && wire === 2) {
      const pos = decodePosition(r.readBytes());
      out.lat = pos.lat;
      out.lon = pos.lon;
      out.bearing = pos.bearing;
      out.speedMs = pos.speedMs;
    } else if (field === 5 && wire === 0) {
      out.timestampSeconds = Number(r.readVarint());
    } else if (field === 7 && wire === 2) {
      out.stopId = r.readString();
    } else if (field === 8 && wire === 2) {
      const v = decodeVehicleDescriptor(r.readBytes());
      out.vehicleId = v.id;
      out.vehicleLabel = v.label;
    } else {
      r.skip(wire);
    }
  }
  return out;
}

function decodeFeedEntity(bytes: Uint8Array): DecodedVehiclePosition | null {
  const r = new ProtoReader(bytes);
  let id = '';
  let vehicleBytes: Uint8Array | null = null;
  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) id = r.readString();
    else if (field === 4 && wire === 2) vehicleBytes = r.readBytes();
    else r.skip(wire);
  }
  if (!vehicleBytes) return null;
  return decodeVehiclePosition(id, vehicleBytes);
}

/**
 * Zero-dependency GTFS-Realtime v2.0 `FeedMessage` decoder extracting
 * header timestamp and `VehiclePosition` entities.
 */
export function decodeGtfsRtFeedMessage(payload: Uint8Array): DecodedFeedMessage {
  const r = new ProtoReader(payload);
  let headerTimestampSeconds: number | null = null;
  const vehicles: DecodedVehiclePosition[] = [];

  while (!r.eof()) {
    const tag = Number(r.readVarint());
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) {
      const header = decodeFeedHeader(r.readBytes());
      headerTimestampSeconds = header.timestampSeconds;
    } else if (field === 2 && wire === 2) {
      const parsed = decodeFeedEntity(r.readBytes());
      if (parsed) vehicles.push(parsed);
    } else {
      r.skip(wire);
    }
  }
  return { headerTimestampSeconds, vehicles };
}
