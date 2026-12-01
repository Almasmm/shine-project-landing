# Shine Project Landing

Independent public React/Vite application. It contains static restaurant data and
does not connect to the dashboard API.

## Development

```powershell
npm ci
npm run dev
```

The development server uses `http://localhost:5173` and fails instead of silently
switching to another port when it is already occupied.

## Production build

```powershell
npm run build
npm start
```

## Docker

```powershell
docker compose up -d --build
```

The site opens on `http://localhost:5173`. Booking submissions are appended to
the `landing_submissions` Docker volume. Email delivery is enabled when
`RESEND_API_KEY`, `BOOKING_FROM`, and `BOOKING_RECIPIENTS` are supplied to
Compose; without them the durable local copy is still written.

The production build prerenders the homepage, three venue pages and booking.
It writes Brotli and Gzip variants alongside text assets. The Node server
selects the variant from `Accept-Encoding` and sets immutable caching on
fingerprinted assets. To use a CDN, set `VITE_ASSET_CDN` to its HTTPS asset
base at build time and publish `dist/assets` there. The CDN must allow
cross-origin requests from the site for fonts and JavaScript modules.
Restaurant photos are served by the existing Unsplash CDN.

Booking is acknowledged after the append to the volume completes. Email
delivery runs in the background with retries. Keep the JSONL file and its
`.sent` ledger on the same durable volume. Use one application replica with
this file-backed queue and deduplication. A shared data store is required
before adding replicas.

Set `RUM_ENABLED=1` in Compose to collect LCP, INP, CLS and TTFB in server logs.
For a build outside Compose, set `VITE_RUM=1` at build time and
`RUM_ENABLED=1` at runtime. Metrics record the route, value and rating.
Set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` to a collector's HTTP traces endpoint
to export traces for booking submissions and email delivery. The collector
and its storage are managed separately from this application.
