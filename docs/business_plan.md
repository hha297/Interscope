# Business Plan: Real-Time 3D Public Transit Tracker

**Working Concept:** *"Flightradar24 for public transit in 3D"*  
**Initial Market:** Finland (HSL Helsinki/Vantaa/Espoo, VR Trains, Waltti cities)  
**Expansion Path:** Nordics (Norway, Sweden) → Europe → Global  
**Operating Model:** Solo developer (3–4 month MVP), Mobile-first (iOS & Android), Open-Core open-source strategy + B2B Unified API monetization.

---

## 1. Executive Summary & Positioning

### Problem Statement
Existing public transit apps (HSL, Entur, Google Maps, Transit) focus primarily on trip planning and ticketing. Vehicle tracking is treated as a secondary 2D feature—typically rendered as small icons or dots that frequently lag, jump across intersections, or fail to convey the actual vehicle type and direction.

### Solution
A dedicated, visually immersive **real-time 3D transit visualization platform**. Instead of flat dots, users see low-poly 3D models matching the real vehicle type (standard bus, articulated bus, double-decker, tram, commuter train, metro, ferry) painted in the local operator's actual livery, smoothly gliding along accurate road and rail geometry.

### Strict Non-Goals (Intentional Boundaries)
To keep engineering scope manageable for a solo builder and avoid regulatory/payment overhead:
* **No ticket sales or fare handling:** The app explicitly states it is a tracking and visualization tool only. Every vehicle card provides a direct external link to the official local operator (e.g., HSL, VR, Ruter) for purchasing tickets.
* **No complex multimodal routing:** The app does not try to replace Google Maps or official journey planners.
* **No unverified taxi fleets initially:** Public open-data APIs rarely provide live taxi GPS feeds. The initial focus is strictly on scheduled public transit modes.

---

## 2. Product Ecosystem (3 Pillars)

1. **Mobile App (iOS & Android — Primary Product)**
   * Full-screen interactive 3D map with smooth camera tilt, rotation, and zoom.
   * **Follow / Ride-Along Mode:** Lock the camera onto a moving bus, tram, or train to watch its live speed, delay status, and next stop.
   * Route/stop search, mode filters (`Bus`, `Tram`, `Train`, `Ferry`), favorite stops, and push delay alerts.
2. **Web Portal (Marketing, Casual Viewing & SEO)**
   * Zero-friction landing page where visitors can immediately watch a lightweight live map (e.g., central Helsinki) to kill time or explore.
   * Programmatic SEO pages per city and route (e.g., `/fi/helsinki/tram-4`, `/fi/vantaa/bus-600`).
   * Two-way deep linking (*Universal Links / App Links*) directing users to open the exact vehicle or route inside the mobile app.
3. **Developer API Portal (B2B Monetization — Phase 2/3)**
   * Dedicated `/api` tab offering a **Unified Global Transit API**.
   * Developers search by country, city, operator, or bounding box and receive one normalized JSON schema across all supported feeds—enriched with map-matched coordinates, delay metrics, and 3D model/livery metadata.

---

## 3. Target Audience & Value Proposition

### B2C (Mobile App Users)
* **Daily Commuters & Students:** Want clear, accurate visual context of where their bus or tram actually is (which turn or stop it is approaching) rather than guessing from a static countdown.
* **Transit Enthusiasts (Trainspotters / Busspotters):** Love observing live transit networks as a miniature living diorama.
* **Tourists & Newcomers:** Benefit from intuitive spatial awareness of how trams, buses, and ferries connect across an unfamiliar city.

### B2B (Unified API Customers)
* **Independent Developers & 3D Studios:** Do not want to parse dozens of incompatible regional formats (HSL MQTT, SIRI XML, GTFS-RT Protobuf) just to build a map or dashboard.
* **Urban Analytics & Mobility Researchers:** Need consistent, cleaned historical delay and reliability metrics across multiple cities.

---

## 4. Revenue Model (Dual Monetization)

| Channel | Free Tier | Paid Tier |
| :--- | :--- | :--- |
| **Mobile App (B2C)** *(via RevenueCat)* | Live 3D map globally, route search, mode filters, up to 3 favorite stops. | **Pro (~€2.99–€4.99/mo or annual):** Ad-free, unlimited favorite stops, custom delay push notifications, vehicle history/fleet stats, and future AR mode. |
| **Unified API (B2B)** *(via Stripe)* | **Sandbox:** Limited daily requests, 15–30s data delay for prototyping and hobby use. | **Pro / Business (~€19–€199/mo):** Low-latency WebSocket streams, pre-snapped map-matched geometry, historical delay analytics, higher rate limits & SLA. |

### Open-Core Strategy (Open-Source Growth Engine)
* **Open-Source (MIT / Apache-2.0):**
  * `packages/transit-3d` (MapLibre + Three.js rendering engine & shader)
  * `packages/adapters` (regional data adapters for HSL, Fintraffic, Entur, GTFS-RT)
  * `assets/models` (base low-poly `.glb` models)
  * `assets/liveries` (JSON color/livery mappings per city)
  * *Why:* Contributors worldwide can submit Pull Requests to add their own cities, operators, and liveries without needing access to your private codebase.
* **Closed / Proprietary:**
  * API key management, rate limiting, and Stripe billing infrastructure.
  * Large-scale historical telemetry storage and commercial analytics.
  * Production cloud scaling and orchestration configs.

---

## 5. Legal & Data Compliance Checklist
* **Attribution:** Every API response and the mobile app's *About* screen must display the required source attribution (e.g., *"Data provided by HSL / Digitransit"*, *"Fintraffic / Digitraffic, CC BY 4.0"*).
* **Reselling Restrictions:** Before enabling paid B2B API billing for any new country or operator, verify that the upstream open-data license permits commercial redistribution and derivative value-added services.
* **App Store / Play Store Guidelines:** Ensure the mobile app delivers clear native value (native navigation/bottom sheets, geolocation, push alerts, offline caching, deep links) rather than functioning as a bare web wrapper.

---

## 6. Financial Overview (Estimated Burn Rate)

### MVP Stage (Finland Only, 0–1,000 Users)
* **Transit Data Feeds (HSL, Fintraffic, Waltti):** €0 / month (Open Data)
* **Map Tiles (OpenFreeMap / free tier):** €0 / month
* **Backend Server (Hetzner VPS in Helsinki):** €5–€15 / month
* **Domain & DNS (Cloudflare):** ~€1–€2 / month (amortized)
* **App Store Accounts:** Apple Developer ($99/year) + Google Play ($25 one-time)
* **Total Monthly Running Cost:** **~€10–€25 / month**

### Growth Stage (Multi-Country, 10,000+ Active Users)
* **Backend Cluster + Redis + Postgres/PostGIS:** €40–€150 / month
* **Self-hosted PMTiles on Cloudflare R2:** €5–€25 / month (near-zero egress fees)
* **Monitoring & Backups:** €0–€30 / month (self-hosted Grafana/Prometheus)
* **Total Monthly Running Cost:** **~€50–€200 / month**

---
