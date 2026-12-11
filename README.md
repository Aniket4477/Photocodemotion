# Living ASCII Portrait

I built **Living ASCII Portrait** to turn any static photo into a living, breathing portrait made purely of monospace ASCII symbols — right inside the browser, with zero backend servers and zero photo uploads.

Drop in a portrait (or try the built-in demo), tune the look, and export a still PNG, plain monospace text, a seamlessly looping MP4/WebM video, or a compact GIF.

---

## How It Works

### 1. Local Image Preparation (`src/image/`)

When you pick, drop, or paste an image:

- **Validation & Safety Checks (`loadImage.ts`)**: Before decoding, the file is checked for empty/oversized payloads (25 MB limit) and inspected by its actual magic-byte signature (JPEG, PNG, GIF, WebP, or AVIF) so disguised files or unsupported HEIC/HEIF containers are rejected cleanly. Post-decode dimension guards block decompression bombs (`16,384 px` max side, `100 MP` max pixels).
- **Orientation & Compositing (`prepareSource.ts`)**: `createImageBitmap(..., { imageOrientation: 'from-image' })` ensures phone portraits arrive upright, composites transparent PNGs onto solid black so transparent areas become empty space, and scales the longest side down to `720 px`.
- **Auto-Levelling & Edge Crispness (`prepareSource.ts`)**: RGB pixels are converted to perceptual luminance (`0.299R + 0.587G + 0.114B`) and stretched across the 2nd–99.5th percentile histogram (with a `0.25` span floor so flat images never divide by zero). A 4-neighbor high-pass edge map is also extracted and blended back at `0.65` weight during sampling so eyes, eyelashes, and fine features stay sharp.
- **One-Click Auto-Tune (`autoTune.ts`)**: Reads the image's mean luminance and standard deviation to automatically raise contrast on flat photos or switch to the light **Paper** theme on bright backgrounds.

### 2. Living Motion & Seamless Looping (`src/render/motion.ts`)

Instead of displaying a frozen block of characters, each cell `(col, row)` is driven by layered oscillators evaluated at its cell center `(vx, vy)`:

- **Breathing & Drift**: Gentle sinusoidal zoom (`1 + 0.016 sin(...)`) paired with subtle figure-8 horizontal/vertical drift.
- **Radial Breeze Waves**: Multi-frequency 2D sine/cosine displacement weighted by distance from the center (`0.35 + 0.65 * radial`), so outer hair and edges sway more while the eyes stay focused.
- **Sweeping Light & Shimmer**: A rotating diagonal light wave sweeps across the face alongside deterministic per-cell phase shimmer, causing characters at tone boundaries to subtly morph in real time.
- **Interactive Pointer Physics (`src/main.ts`)**: Mouse movement adds subtle parallax, dragging pans when zoomed (`cover` or `contain` framing), pinching zooms on touch devices, and tapping/clicking sends a decaying radial ripple across the grid.
- **Seamless Loop Mode**: By default, every angular frequency `ω` is snapped to an exact integer harmonic `k * 2π / T` of the chosen loop duration (`4s`, `6s`, `8s`, or `12s`). Because every oscillator completes whole cycles in `T` seconds, the last frame flows back into frame `0` with no jump.

### 3. Dual Rendering Engine & Performance Governor (`src/render/`)

Both renderers implement the same `Renderer` interface (`src/render/types.ts`) and share `renderAsciiText` (`src/render/textRenderer.ts`) so plain-text output is always identical:

- **WebGL2 Shader Path (`webgl.ts`)**: Evaluates all cell coordinates, bilinear luminance sampling, edge boosting, `v^1.35` gamma + `tanh` S-curve contrast, motion waves, and ramp/shade lookup directly inside a fragment shader using a monochrome glyph-strip texture, with an optional second-pass FBO phosphor glow.
- **Canvas 2D Glyph-Alpha Blitter (`canvas2d.ts`, `glyphAtlas.ts`)**: If WebGL2 is unavailable or loses its GPU context (`webglcontextlost`), the stage switches automatically without reloading the page to a pre-rendered glyph-alpha mask atlas paired with a 24×256 theme-blend `Uint32Array` lookup table and a 1/8-resolution glow composite.
- **Performance Governor (`governor.ts`)**: Tracks the median of the last 60 frame render times. If frame times rise above `22 ms`, it gracefully disables glow, steps column density down by `10` (to a minimum of `70`), and caps at `30 fps` — recovering one step whenever frame times stay under `10 ms` for 5 seconds, without ever exceeding your chosen slider values.

### 4. Themes, Presets & Mobile Controls (`src/ui/`, `src/app/`)

- **5 Themes (`themes.ts`)**: **Slate**, **Phosphor**, **Amber**, **Mono**, and **Paper**, each built from a 24-step tonal lookup table and matching glow color.
- **4 Symbol Ramps (`ramps.ts`)**: **Classic** (` .:-=+*#%@`), **Smooth**, **Detailed** (68 characters), and **Binary**.
- **5 Presets (`presets.ts`)**: Portrait, High contrast, Soft, Retro terminal, and Detailed.
- **Responsive & Accessible UI**: Desktop uses a floating glass HUD (`H` hides all controls for fullscreen viewing; `Space` toggles play/pause when the stage is focused). On mobile (`<= 768 px`), controls collapse into a tabbed bottom sheet (**Look**, **Motion**, **Frame**, **Export**) with `44 px+` touch targets, and `prefers-reduced-motion` starts paused on a still frame. Only non-sensitive UI preferences are saved locally in `localStorage`.

### 5. 100% Client-Side Exports (`src/export/`)

- **PNG (`png.ts`)**: Renders the current frame onto an offscreen canvas at `1x`, `2x`, or `4x` stage resolution (capped at `8192 px` longest side and `16 MP` total area).
- **TXT (`text.ts`)**: Serializes the active grid on demand as clean monospace text with trailing spaces trimmed per line, ready to copy or download.
- **Looping Video (`video.ts`, `frameStepper.ts`)**: Steps deterministically through `N = T * 30` frames at `t = (i / N) * T` (continuing even if the tab is backgrounded) and encodes via hardware-accelerated WebCodecs `VideoEncoder` + `mediabunny` (H.264 MP4 when supported, otherwise VP9/VP8 WebM), falling back automatically to `MediaRecorder` if WebCodecs is unavailable.
- **Looping GIF (`gif.ts`, `gifWorker.ts`)**: Encodes `15 fps` frames (max `600 px` wide, glow off) inside a background Web Worker using `gifenc` with an exact 25-color palette derived from the active theme — avoiding expensive color quantization passes and supporting instant cancellation.

---

## Privacy & Security Design

- **Photos Never Leave Your Device**: No backend, no database, no accounts, and no analytics or third-party runtime requests.
- **Hardened Browser Headers (`vercel.json`)**: Strict `Content-Security-Policy` (`default-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy`.
- **Safe DOM & Upload Handling**: Zero `innerHTML` usage across `src/`, magic-byte + dimension validation on uploads, and debug/test hooks restricted strictly to local loopback development.
