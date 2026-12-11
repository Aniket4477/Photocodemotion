# Architectural & Product Decisions

This file records defaults and engineering choices made while implementing the Living ASCII Portrait build plan.

## Phase 0: Scaffold

- **TypeScript 6.0.3 (`Apache-2.0`)**: Selected instead of 7.0.2 because `typescript-eslint@8.75.0` declares `typescript: >=4.8.4 <6.1.0`.
- **Pinned devDependencies (all MIT or Apache-2.0)**: `vite@8.4.2` (MIT), `vitest@5.1.2` (MIT), `@playwright/test@1.65.2` (Apache-2.0), `@types/node@26.6.12` (MIT), `eslint@10.16.0` (MIT), `@eslint/js@10.0.1` (MIT), `typescript-eslint@8.75.0` (MIT), `eslint-config-prettier@10.2.0` (MIT), `prettier@3.10.2` (MIT), `globals@17.15.0` (MIT).
- **Reference files**: All four original files (`index.html`, `ascii_motion.py`, `photo-data.js`, `photo.jpg`) are preserved unmodified inside `reference/`. `ascii_motion.py` and `photo.jpg` are left unmodified at root so the terminal runner continues to work; `public/demo/photo.jpg` serves the static demo photo for the web app (`~100 KB`, under the 150 KB budget).
- **Build & test scripts**: `npm run build` runs `tsc --noEmit && vite build`; `npm test` runs `vitest run` in `tests/**/*.test.ts`; `npm run test:e2e` runs Playwright against `vite preview` on port `4173`.

## Phase 1: Port and Parity

- **Classic timing in Phase 1**: `loop` defaults to `false` and `motion` defaults to `1.15` in Phase 1 so live timing matches `reference/index.html` verbatim; Phase 3 will flip `loop` to `true` (`motion: 1.0`) as the default.
- **On-demand text serialization**: `Canvas2DRenderer.toText()` computes ASCII lines only when requested (Copy Text / golden tests) instead of rebuilding a multi-kilobyte string every animation frame.
- **Image loading & transparency**: Images decode via `createImageBitmap(file, { imageOrientation: 'from-image' })` (with an object-URL fallback that always revokes URLs) and are composited onto `#000000` before luminance extraction so transparent PNG areas become empty space.
- **Keyboard ergonomics**: Spacebar only toggles Play/Pause when `document.activeElement` is `document.body` or the `<canvas>`, preventing accidental hijack when a button or slider is focused.

## Phase 2: Product Shell

- **Auto-tune heuristic**: `autoTuneFromSource` maps standard deviation of luminance (`stdLum`) around a 0.24 portrait baseline into a contrast multiplier clamped to `[0.6, 2.2]` (0.05 steps) and selects the light `paper` theme when `meanLum > 0.6` (otherwise `slate`).
- **Touch scroll vs pan**: At `zoom === 1` in `cover` mode, `#asciiCanvas` uses `touch-action: pan-y` so mobile visitors can swipe down to the landing sections naturally while taps still trigger ripples; zooming in (`zoom > 1`) or selecting `contain` switches to `touch-action: none` for full 2D drag-panning and pinch-zoom.
- **OG preview image**: `public/og-image.png` (1200×630) is captured directly from the live ASCII renderer at `t = 0`.

## Phase 3: Export and Looping

- **Export muxers (`MIT`)**: Selected `mp4-muxer@5.2.2` (MIT) and `webm-muxer@5.1.4` (MIT) alongside `gifenc@1.0.3` (MIT) over `mediabunny` (`MPL-2.0`) so all runtime dependencies strictly satisfy the MIT / Apache-2.0 / BSD license requirement. All three are lazy-loaded via dynamic `import()` or Web Worker so the initial JS bundle stays under 15 KB gzipped.
- **Seamless loop timing**: `loop: true` and `loopSeconds: 8` (`motion: 1.0`) are now enabled by default. Every angular frequency in `render/motion.ts` snaps to `k * 2π / T` (`k >= 1`), and `motion` scales oscillation amplitude in loop mode so `motionAt(0) === motionAt(T)` within `1e-9` while keeping classic non-looping timing available behind the Loop/Classic toggle.
- **Video fallback**: Runtime feature detection uses `VideoEncoder.isConfigSupported` first (H.264 MP4 -> VP9/VP8 WebM) and falls back to `MediaRecorder` via `MediaRecorder.isTypeSupported` with a real-time warning; user-agent sniffing is never used.

## Phase 4: Performance

- **Canvas 2D glyph-alpha blitter (`render/glyphAtlas.ts`, `render/canvas2d.ts`)**: Pre-renders ramp glyphs into a flattened alpha mask array and precomputes a 24×256 theme-blend `Uint32Array` lookup table so each frame blits directly into `ImageData`, replacing per-cell `fillText` and `shadowBlur`. Glow is composited in one 1/8-resolution pass.
- **WebGL2 renderer (`render/webgl.ts`)**: Evaluates all cell-centre motion, bilinear sampling, edge detail, and tone-curve math in the fragment shader against a monochrome glyph-strip texture, with an optional second-pass FBO glow. Automatically falls back to `Canvas2DRenderer` on unavailable WebGL2 or `webglcontextlost` without reloading the page. Both renderers share `renderAsciiText` (`render/textRenderer.ts`) so text output is identical.
- **Performance governor (`render/governor.ts`)**: Tracks the median of the last 60 frame render times. Above 22 ms: turns glow off, steps columns down by 10 to 70, then caps at 30 fps; recovers one step when median stays under 10 ms for 5 seconds, never exceeding the visitor's slider ceiling.
- **Playwright workers**: Configured `workers: 1` in `playwright.config.ts` so the 190-column 60 fps timing assertion is not starved by concurrent video/GIF encoding workers.

## Phase 5: Launch

- **Static Vercel config (`vercel.json`)**: Pure static output (`dist/`) with immutable caching on `/assets/*`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`. No serverless functions or analytics are configured.
- **Demo photo replacement**: Controlled by a single `DEMO_PHOTO` constant in `src/main.ts` pointing to `/demo/photo.jpg`.
- **Browser matrix**: Automated Playwright QA ran on Chromium 159 (desktop `1440×900`, `1280×720`, and mobile `390×844` with `prefers-reduced-motion`). Firefox, Safari, iOS Safari, and Android Chrome support is documented in `README.md` based on runtime `VideoEncoder.isConfigSupported` / `MediaRecorder.isTypeSupported` feature detection and marked as not executed on physical hardware locally.

## Post-Launch Maintenance: Muxer Migration

- **Migrated to `mediabunny@1.66.6` (`MPL-2.0`)**: Replaced deprecated `mp4-muxer@5.2.2` and `webm-muxer@5.1.4` in `src/export/video.ts` per user request after Vercel build logs flagged deprecation warnings. Still lazy-loaded via dynamic `import('mediabunny')` so initial page JS stays under 22 KB gzipped.
