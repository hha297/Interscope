# Unified Transit API Reference (v1)

Base URL (local dev): `http://localhost:8080`

## REST Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health`, `/ready`, `/api/v1/health` | Service & per-adapter health report |
| `GET` | `/api/v1/regions` | Supported regions (filters: `country`, `q`) |
| `GET` | `/api/v1/operators` | Transit operators and official ticket links (`region`, `country`) |
| `GET` | `/api/v1/routes` | Active routes derived from live/mock vehicle feed (`region`, `mode`, `q`) |
| `GET` | `/api/v1/stops` | Indexed stops (`region`, `q`) |
| `GET` | `/api/v1/vehicles` | Snapshot of vehicles (`region`, `mode`, `route`, `operator`, `bbox`, `limit`) |
| `GET` | `/api/v1/vehicles/:id` | Single vehicle lookup (returns `404` when expired/missing) |

`bbox` format: `minLon,minLat,maxLon,maxLat` (returns `400 INVALID_BBOX` on malformed input).

## WebSocket Protocol (`/api/v1/realtime`, v1)

Client → Server:
```json
{
  "version": 1,
  "type": "SUBSCRIBE_REGION",
  "region": "fi-hsl",
  "bbox": [24.8, 60.1, 25.2, 60.4],
  "modes": ["bus", "tram"]
}
```
Also supports `UNSUBSCRIBE` and `PING`.

Server → Client:
- `SNAPSHOT`
- `VEHICLE_CREATED`
- `VEHICLE_UPDATED`
- `VEHICLE_REMOVED`
- `FEED_STATUS_CHANGED`
- `REGION_STATUS_CHANGED`
- `PONG`
- `ERROR`
