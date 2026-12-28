import { describe, expect, it } from 'vitest';
import { parseDigitransitTopic } from './index.js';
import { decodeGtfsRtVehiclePositions } from './protobuf.js';

function encodeVarint(value: number): number[] {
  const bytes: number[] = [];
  let n = BigInt(value);
  while (n >= 0x80n) {
    bytes.push(Number((n & 0x7fn) | 0x80n));
    n >>= 7n;
  }
  bytes.push(Number(n));
  return bytes;
}

function encodeFieldBytes(field: number, payload: number[]): number[] {
  return [...encodeVarint((field << 3) | 2), ...encodeVarint(payload.length), ...payload];
}

function encodeString(field: number, str: string): number[] {
  return encodeFieldBytes(field, Array.from(new TextEncoder().encode(str)));
}

function encodeFloat(field: number, val: number): number[] {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, val, true);
  return [...encodeVarint((field << 3) | 5), ...Array.from(new Uint8Array(buf))];
}

describe('digitransit-mqtt adapter', () => {
  it('parses Waltti GTFS-RT MQTT topics across Finnish cities', () => {
    const parsed = parseDigitransitTopic(
      '/gtfsrt/vp/OULU///BUS/102/0/Metelinkangas/T_T_26_102_0/361417/15:05/6851_3492/65;25/04/37/91/1/3300FC/',
    );
    expect(parsed).toEqual({
      feedId: 'OULU',
      mode: 'bus',
      routeId: '102',
      directionId: '0',
      headsign: 'Metelinkangas',
      tripId: 'T_T_26_102_0',
      vehicleId: '6851_3492',
      shortName: '1',
      color: '#3300FC',
    });

    const vaasa = parseDigitransitTopic(
      '/gtfsrt/vp/Vaasa///BUS/1040/0/Lentokenttä/Lifti_1040/302425/15:10/6957_507/63;21/15/09/39/4//',
    );
    expect(vaasa?.feedId).toBe('Vaasa');
    expect(vaasa?.shortName).toBe('4');
    expect(vaasa?.color).toBeNull();
  });

  it('decodes synthetic GTFS-RT FeedMessage VehiclePosition protobuf bytes accurately', () => {
    const pos = [
      ...encodeFloat(1, 65.0121),
      ...encodeFloat(2, 25.4651),
      ...encodeFloat(3, 182.5),
      ...encodeFloat(5, 11.2),
    ];
    const trip = [...encodeString(1, 'TRIP_1'), ...encodeString(5, '102')];
    const vehDesc = [...encodeString(1, '6851_3492')];
    const vp = [
      ...encodeFieldBytes(1, trip),
      ...encodeFieldBytes(2, pos),
      ...encodeVarint((5 << 3) | 0),
      ...encodeVarint(1766920000),
      ...encodeFieldBytes(8, vehDesc),
    ];
    const entity = [...encodeString(1, 'entity-1'), ...encodeFieldBytes(4, vp)];
    const feed = new Uint8Array(encodeFieldBytes(2, entity));

    const decoded = decodeGtfsRtVehiclePositions(feed);
    expect(decoded).toHaveLength(1);
    expect(decoded[0]?.vehicleId).toBe('6851_3492');
    expect(decoded[0]?.tripId).toBe('TRIP_1');
    expect(decoded[0]?.routeId).toBe('102');
    expect(decoded[0]?.lat).toBeCloseTo(65.0121, 3);
    expect(decoded[0]?.lon).toBeCloseTo(25.4651, 3);
    expect(decoded[0]?.bearing).toBeCloseTo(182.5, 1);
    expect(decoded[0]?.speedMs).toBeCloseTo(11.2, 1);
    expect(decoded[0]?.timestampSeconds).toBe(1766920000);
  });
});
