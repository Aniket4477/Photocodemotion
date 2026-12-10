# Living ASCII Portrait

Drop in any photo and instantly see it come alive as a breathing, swaying, light-catching ASCII symbol portrait. Everything runs locally inside your browser — no backend, no accounts, and no photo ever leaves your device.

## Running Locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite (by default `http://localhost:5173`).

### Other Scripts

- `npm run build` — Type-check (`tsc --noEmit`) and build the static bundle into `dist/`
- `npm run preview` — Preview the production build locally
- `npm test` — Run Vitest unit tests
- `npm run test:e2e` — Run Playwright end-to-end tests (parity, product shell, exports, performance)
- `npm run lint` — Run ESLint
- `npm run format:check` — Verify Prettier formatting

## Swapping the Demo Photo

1. Place your replacement image (`<= 150 KB` WebP or JPEG recommended) inside `public/demo/`.
2. Update the single `DEMO_PHOTO` constant in `src/main.ts`:

```ts
export const DEMO_PHOTO = '/demo/photo.jpg';
```

## Deploying to Vercel

This project builds to a pure static site (`dist/`) with no serverless functions:

- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`

`vercel.json` sets static asset caching for `/assets/*` and privacy-safe response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`).

## Extending the App

- **Renderers**: Implement the `Renderer` interface in `src/render/types.ts` (`setSource`, `resize`, `render`, `toText`). `src/render/canvas2d.ts` uses a pre-rendered glyph-alpha blitter; `src/render/webgl.ts` runs cell math in a WebGL2 fragment shader and falls back to Canvas 2D automatically on context loss.
- **Themes & Symbol Ramps**: Add entries to `THEMES` in `src/render/themes.ts` and `RAMPS` in `src/render/ramps.ts`.
- **Presets**: Add named `Settings` bundles in `src/app/presets.ts`.
- **Exports**: Offscreen PNG (`src/export/png.ts`), plain TXT (`src/export/text.ts`), deterministic looping video (`src/export/video.ts`), and Web Worker GIF (`src/export/gif.ts`).

## Browser Matrix & Export Support

All rendering, PNG export, and plain-text export work across modern desktop and mobile browsers. Video export detects capabilities at runtime via `VideoEncoder.isConfigSupported` and `MediaRecorder.isTypeSupported` without user-agent sniffing.

| Browser                    | PNG / TXT | GIF (Web Worker) | Video (MP4 / WebM)                                         | Verification Status                                    |
| -------------------------- | --------- | ---------------- | ---------------------------------------------------------- | ------------------------------------------------------ |
| Chrome (Desktop, latest)   | Yes       | Yes              | WebCodecs H.264 MP4 (or VP9 WebM)                          | Automated E2E verified (Chromium 159)                  |
| Edge (Desktop, latest)     | Yes       | Yes              | WebCodecs H.264 MP4 (or VP9 WebM)                          | Same Chromium/WebCodecs engine (not tested separately) |
| Firefox (Desktop, latest)  | Yes       | Yes              | WebCodecs VP9/VP8 WebM or `MediaRecorder` fallback         | By spec / runtime feature detection (not run locally)  |
| Safari (Desktop, latest)   | Yes       | Yes              | WebCodecs H.264 MP4 (or `MediaRecorder` MP4 fallback)      | By spec / runtime feature detection (not run locally)  |
| Safari on iOS (16+)        | Yes       | Yes              | WebCodecs H.264 MP4 (16.4+) or `MediaRecorder` fallback    | By spec / runtime feature detection (not run locally)  |
| Chrome on Android (latest) | Yes       | Yes              | WebCodecs H.264 MP4 / VP9 WebM or `MediaRecorder` fallback | By spec / runtime feature detection (not run locally)  |

## Read-Only Reference Files

`reference/` holds the unmodified original prototype files (`index.html`, `ascii_motion.py`, `photo-data.js`, `photo.jpg`). `ascii_motion.py` at the repository root is the standalone terminal version and is not part of the website.
