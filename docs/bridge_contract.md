# Native ↔ WebView Bridge Contract (v1)

Package: `@interscope/bridge-contract`

## Fundamental Boundary
- **WebView owns:** MapLibre GL JS, Three.js scene, vehicle interpolation, and direct WebSocket streaming.
- **React Native owns:** Navigation, filters, favorites, bottom sheet, location, push notifications, and external operator links.
- High-frequency GPS updates MUST NOT traverse `postMessage`.

## Commands (React Native → WebView)
- `MAP_SET_REGION` (`lat`, `lon`, `zoom`, optional `pitch`, `bearing`, `region`)
- `MAP_SET_FILTERS` (`modes`, optional `routeQuery`)
- `MAP_FOLLOW_VEHICLE` (`vehicleId | null`)
- `MAP_SET_THEME` (`'dark' | 'light'`)
- `MAP_SET_QUALITY` (`'high' | 'balanced' | 'battery_saver'`)
- `BRIDGE_PING` (`ts`)

## Events (WebView → React Native)
- `MAP_READY`
- `VEHICLE_SELECTED` (`vehicleId`, optional `snapshot`)
- `VEHICLE_DESELECTED`
- `CAMERA_IDLE` (`bbox`, `zoom`, optional `pitch`, `bearing`)
- `STREAM_STATUS` (`connected`, `region`, optional `vehicleCount`, `error`)
- `FOLLOW_RELEASED` (`vehicleId`, `reason`)
- `BRIDGE_ERROR` (`code`, `message`)
- `BRIDGE_PONG` (`ts`)

All messages are validated at runtime with Zod schemas before handling.
