import { FONT_STACK } from './motion';
import { RAMPS } from './ramps';
import { BRIGHT_SHADES, THEMES } from './themes';
import type { RampKey, ThemeKey } from './types';

export interface GlyphAlphaAtlas {
  readonly ramp: string;
  readonly cellW: number;
  readonly cellH: number;
  readonly pad: number;
  readonly strideW: number;
  readonly strideH: number;
  readonly cellArea: number;
  /** Flattened alpha bytes [charIdx * cellArea + y * strideW + x]. */
  readonly alphas: Uint8Array;
}

export interface ThemeBlendTable {
  readonly bgPacked: number;
  readonly glowColor: string;
  readonly isLight: boolean;
  /** Packed ABGR Uint32 values for [shadeIdx * 256 + alphaByte]. */
  readonly lut: Uint32Array;
}

function parseColorRgb(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(color);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return [255, 255, 255];
}

function packAbgr(r: number, g: number, b: number): number {
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function buildThemeBlendTable(themeKey: ThemeKey): ThemeBlendTable {
  const theme = THEMES[themeKey];
  const [bgR, bgG, bgB] = parseColorRgb(theme.background);
  const bgPacked = packAbgr(bgR, bgG, bgB);
  const lut = new Uint32Array(BRIGHT_SHADES * 256);

  for (let s = 0; s < BRIGHT_SHADES; s++) {
    const [fgR, fgG, fgB] = parseColorRgb(theme.colors[s] ?? '#ffffff');
    const base = s << 8;
    for (let a = 0; a < 256; a++) {
      // Match GPU dark-canvas text AA contrast curve
      const t = Math.pow(a / 255, 1.35);
      const r = Math.round(bgR + (fgR - bgR) * t);
      const g = Math.round(bgG + (fgG - bgG) * t);
      const b = Math.round(bgB + (fgB - bgB) * t);
      lut[base | a] = packAbgr(r, g, b);
    }
  }

  return {
    bgPacked,
    glowColor: theme.glowColor,
    isLight: theme.isLight,
    lut,
  };
}

/**
 * Pre-render each ramp glyph once into an alpha mask array so Canvas2D frames
 * blit straight into a Uint32Array without thousands of fillText or drawImage calls.
 */
export function buildGlyphAlphaAtlas(
  rampKey: RampKey,
  charW: number,
  charH: number,
  fontSize: number,
  dpr: number,
): GlyphAlphaAtlas {
  const ramp = RAMPS[rampKey];
  const cellW = Math.max(1, Math.round(charW * dpr));
  const cellH = Math.max(1, Math.round(charH * dpr));
  const pad = 2;
  const strideW = cellW + pad * 2;
  const strideH = cellH + pad * 2;
  const cellArea = strideW * strideH;
  const glyphCount = ramp.length;

  const canvas = document.createElement('canvas');
  canvas.width = glyphCount * strideW;
  canvas.height = strideH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create glyph atlas 2D context.');
  }

  // Draw white glyphs onto opaque black so Skia applies the exact same text AA gamma
  // as drawing onto the dark stage canvas; the red channel is the effective coverage.
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, strideH);
  ctx.font = `600 ${(fontSize * dpr).toFixed(2)}px ${FONT_STACK}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';

  for (let i = 0; i < glyphCount; i++) {
    const ch = ramp[i] ?? ' ';
    if (ch === ' ') continue;
    ctx.fillText(ch, i * strideW + pad, pad);
  }

  const img = ctx.getImageData(0, 0, canvas.width, strideH).data;
  const alphas = new Uint8Array(glyphCount * cellArea);
  const sheetStride = canvas.width;

  for (let i = 0; i < glyphCount; i++) {
    if ((ramp[i] ?? ' ') === ' ') continue;
    const dstBase = i * cellArea;
    const srcX0 = i * strideW;
    for (let y = 0; y < strideH; y++) {
      const rowOffset = y * sheetStride + srcX0;
      const dstRow = dstBase + y * strideW;
      for (let x = 0; x < strideW; x++) {
        const p = (rowOffset + x) * 4;
        alphas[dstRow + x] = Math.round(
          ((img[p] ?? 0) + (img[p + 1] ?? 0) + (img[p + 2] ?? 0)) / 3,
        );
      }
    }
  }

  canvas.width = 0;
  canvas.height = 0;

  return { ramp, cellW, cellH, pad, strideW, strideH, cellArea, alphas };
}

/**
 * Build a grayscale white glyph strip [rampLength x 1] for WebGL2 shader tinting.
 */
export function buildMonochromeGlyphStrip(
  rampKey: RampKey,
  charW: number,
  charH: number,
  fontSize: number,
  dpr: number,
): { canvas: HTMLCanvasElement; cellW: number; cellH: number; glyphCount: number } {
  const ramp = RAMPS[rampKey];
  const cellW = Math.max(2, Math.ceil(charW * dpr));
  const cellH = Math.max(2, Math.ceil(charH * dpr));
  const glyphCount = ramp.length;

  const canvas = document.createElement('canvas');
  canvas.width = glyphCount * cellW;
  canvas.height = cellH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create WebGL glyph strip canvas.');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `600 ${(fontSize * dpr).toFixed(2)}px ${FONT_STACK}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';

  for (let i = 0; i < glyphCount; i++) {
    const ch = ramp[i] ?? ' ';
    if (ch === ' ') continue;
    ctx.fillText(ch, i * cellW, 0);
  }

  return { canvas, cellW, cellH, glyphCount };
}
