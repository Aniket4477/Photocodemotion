import type { PreparedSource } from '../render/types';

export const EDGE_WEIGHT = 0.65;

/**
 * Compute normalized auto-levelled luminance and high-pass edge map from raw RGBA pixels.
 * Exported as a pure function so unit tests can verify edge cases without a DOM canvas.
 */
export function prepareSourceFromRgba(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PreparedSource {
  const total = width * height;
  const raw = new Float32Array(total);
  const hist = new Uint32Array(256);

  let sum = 0;
  let sumSq = 0;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = data[p] ?? 0;
    const g = data[p + 1] ?? 0;
    const b = data[p + 2] ?? 0;
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    raw[i] = l;
    sum += l;
    sumSq += l * l;
    const bin = Math.min(255, Math.max(0, Math.round(l * 255)));
    hist[bin] = (hist[bin] ?? 0) + 1;
  }

  const meanLum = total > 0 ? sum / total : 0;
  const variance = total > 0 ? Math.max(0, sumSq / total - meanLum * meanLum) : 0;
  const stdLum = Math.sqrt(variance);

  // Auto-level using the 2nd and 99.5th percentiles; 0.25 floor prevents /0 on flat images.
  let lowBin = 0;
  let highBin = 255;
  let acc = 0;
  const lowCut = total * 0.02;
  const highCut = total * 0.995;

  for (let b = 0; b < 256; b++) {
    acc += hist[b] ?? 0;
    if (acc < lowCut) lowBin = b;
    if (acc < highCut) highBin = b;
  }

  const lo = lowBin / 255;
  const span = Math.max(0.25, highBin / 255 - lo);

  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const val = ((raw[i] ?? 0) - lo) / span;
    lum[i] = Math.min(1, Math.max(0, val));
  }

  // Subtle 4-neighbor high-pass detail map so eyelashes, pupils, and fine edges stay crisp.
  const edge = new Float32Array(total);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const blur =
        ((lum[idx - width] ?? 0) +
          (lum[idx + width] ?? 0) +
          (lum[idx - 1] ?? 0) +
          (lum[idx + 1] ?? 0)) *
        0.25;
      edge[idx] = (lum[idx] ?? 0) - blur;
    }
  }

  return { width, height, lum, edge, meanLum, stdLum };
}

/**
 * Downscale (or upscale tiny sources) into an offscreen canvas, composite on black
 * so transparent PNGs map to empty ASCII space, and extract luminance + edge maps.
 */
export function prepareSource(
  source: ImageBitmap | HTMLImageElement,
  maxDim = 720,
): PreparedSource {
  const srcW = source.width;
  const srcH = source.height;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const width = Math.max(32, Math.round(srcW * scale));
  const height = Math.max(32, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not create 2D canvas context for source preparation.');
  }

  // Composite onto black first so transparent PNG regions render as empty space.
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  const { data } = ctx.getImageData(0, 0, width, height);
  return prepareSourceFromRgba(data, width, height);
}

/**
 * Bilinear luminance sample at normalized coordinates (nx, ny) in [0, 1],
 * clamped safely to source bounds with the high-pass edge term added back.
 */
export function sampleSource(src: PreparedSource, nx: number, ny: number): number {
  const { width, height, lum, edge } = src;
  if (width <= 0 || height <= 0) return 0;
  if (width === 1 || height === 1) {
    const x = Math.min(width - 1, Math.max(0, Math.round(nx * (width - 1))));
    const y = Math.min(height - 1, Math.max(0, Math.round(ny * (height - 1))));
    return lum[y * width + x] ?? 0;
  }

  const fx = Math.min(width - 1.001, Math.max(0, nx * (width - 1)));
  const fy = Math.min(height - 1.001, Math.max(0, ny * (height - 1)));
  const x0 = fx | 0;
  const y0 = fy | 0;
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = y0 * width + x0;
  const i10 = i00 + 1;
  const i01 = i00 + width;
  const i11 = i01 + 1;

  const v00 = lum[i00] ?? 0;
  const v10 = lum[i10] ?? 0;
  const v01 = lum[i01] ?? 0;
  const v11 = lum[i11] ?? 0;

  const l0 = v00 + (v10 - v00) * tx;
  const l1 = v01 + (v11 - v01) * tx;
  const sampled = l0 + (l1 - l0) * ty;

  return sampled + (edge[i00] ?? 0) * EDGE_WEIGHT;
}
