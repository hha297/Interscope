# Data Sources & Credentials

| Variable | Purpose | Mandatory | Registration / Docs | License / Attribution |
| :--- | :--- | :--- | :--- | :--- |
| `MOCK_FEEDS` | Enables deterministic Helsinki simulation (`true` by default) | No | Built-in | MIT (Development Only) |
| `DIGITRANSIT_MQTT_URL` | HSL HFP v2 realtime MQTT endpoint (`wss://mqtt.hsl.fi:443/`) | Only when `HSL_FEED_ENABLED=true` | https://digitransit.fi/en/developers/apis/5-realtime-api/ | HSL / Digitransit, CC BY 4.0 |
| `DIGITRANSIT_SUBSCRIPTION_KEY` | Required for Digitransit Routing / GTFS APIs | No (MVP MQTT) | https://portal-api.digitransit.fi/ | HSL / Digitransit |
| `FINNTRAFFIC_BASE_URL` | Digitraffic Railway API (`https://rata.digitraffic.fi/api/v1`) | Only when `VR_FEED_ENABLED=true` | https://www.digitraffic.fi/en/railway-traffic/ | Fintraffic / Digitraffic, CC BY 4.0 |
| `FINNTRAFFIC_USER_AGENT` | Recommended `Digitraffic-User` header | Recommended for live VR | https://www.digitraffic.fi/en/ | N/A |
| `MAP_STYLE_URL` | Vector map style (default OpenFreeMap) | No | https://openfreemap.org/ | Verify commercial terms before high-scale launch |
| `STRIPE_SECRET_KEY` | B2B API billing (Phase 2+) | No (MVP) | https://stripe.com/ | Proprietary |
| `REVENUECAT_IOS_KEY` / `ANDROID_KEY` | Mobile Pro subscriptions (Phase 2+) | No (MVP) | https://www.revenuecat.com/ | Proprietary |
