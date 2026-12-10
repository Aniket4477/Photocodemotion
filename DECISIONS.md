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
