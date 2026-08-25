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
```

## Docker

```powershell
docker compose up -d --build
```

The site opens on `http://localhost:5173`. Booking submissions are appended to
the `landing_submissions` Docker volume. Email delivery is enabled when
`RESEND_API_KEY`, `BOOKING_FROM`, and `BOOKING_RECIPIENTS` are supplied to
Compose; without them the durable local copy is still written.
