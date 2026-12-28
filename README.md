# AetherScope XR

Commercial-grade photorealistic 3D optical kaleidoscope for Android XR, PCVR, and Desktop 3D.

## Highlights
- **Photorealistic PBR Stained Glass Engine:** Snell IOR refraction (`1.50`–`1.74`), Schlick Fresnel grazing reflections, chromatic prism dispersion, Beer-Lambert depth absorption, 5 procedural glass textures (`seedy`, `waterglass`, `frosted`, `obsidian`, `dichroic`), metallic PBR lead/brass seams, backlit caustics, ACES Filmic HDR bloom, and Adaptive Quality (`Ultra` / `High` / `Performance`) targeting 72–120 FPS in XR.
- **Luxury Spatial UX & Comfort:** WebXR grab-to-twist barrel rotation, tilt-to-gravity shift, shake-to-scatter with controller haptics, frosted-glass HUD with rosette/chamber/symmetry thumbnails, one-click Zen Immersion Mode (`Z`) with optional auto-hide, Comfort & Safety drawer (max rotation speed cap, peripheral comfort vignette, Photosensitivity Soft-Pulse Guard), and skippable first-run onboarding.
- **375 Hz 6-Band "Boots & Cats" AudioWorklet Pipeline:** Dedicated off-main-thread `AudioWorkletProcessor` (`public/audio/eq-worklet.js`) running at every 128-sample render quantum (`375 Hz` at 48 kHz) with cascaded 4th-order bandpass isolation (`Sub`, `Kick`, `Low-Mid`, `Mid`, `Snare`, `Treble`), sub-frame peak holding, zero-allocation hot path, `SharedArrayBuffer` (when cross-origin isolated) with pre-allocated `MessagePort` fallback, automatic `AudioContext` latency compensation (`baseLatency + outputLatency`), Spotify PKCE & YouTube Music sync, and a toggleable Live 6-Band EQ Ring with live Hz / ms / FPS telemetry.
- **Neon PostgreSQL Cloud Sync & Commercial Licensing:** Idempotent schema (`db/schema.sql`) and Express API (`server/index.ts`) supporting cloud-synced settings, unlimited "My Kaleidoscopes" presets with short `?preset=<CODE>` share links, modular $20 Pro entitlement gating with Demo Preview mode, and Stripe / LemonSqueezy / Gumroad payment webhooks.

## Quick Start

```bash
npm install --legacy-peer-deps
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`. In development, Vite automatically mounts the Express `/api/*` backend middleware (using Neon PostgreSQL when `DATABASE_URL` is configured, or seamless local memory + `localStorage` fallback when offline).

## Database Migration (Neon PostgreSQL)

1. Set `DATABASE_URL` in `.env` to your Neon PostgreSQL connection string.
2. Validate SQL statements without touching the database:
   ```bash
   npm run db:migrate:dry
   ```
3. Apply the schema to Neon:
   ```bash
   npm run db:migrate
   ```

## Scripts
- `npm run dev` — Start Vite dev server with embedded `/api/*` middleware on port `3000`
- `npm run server` — Run standalone Express + Neon API server on `API_PORT` (default `3001`)
- `npm run build` — Production Vite bundle
- `npm run lint` — Strict TypeScript check (`tsc --noEmit`)
- `npx tsx --test src/kaleidoscope/*.test.ts` — Run all 32 DSP, optics, beat clock, and cloud/licensing unit tests

## SharedArrayBuffer (COOP/COEP) Note
`DeviceAudioListener` automatically uses lock-free `SharedArrayBuffer` transport when the host serves `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, and falls back seamlessly to a pre-allocated `MessagePort` when hosting alongside popup-based OAuth (`window.opener`) without COOP/COEP.
