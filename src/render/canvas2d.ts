import { sampleSource } from '../image/prepareSource';
import {
  buildGlyphAlphaAtlas,
  buildThemeBlendTable,
  type GlyphAlphaAtlas,
  type ThemeBlendTable,
} from './glyphAtlas';
import {
  CONTRAST_SCALE,
  GAMMA_POST,
  GAMMA_PRE,
  RIPPLE_DECAY,
  RIPPLE_DISPLACE_SCALE,
  RIPPLE_MIN_AMP,
  RIPPLE_SPATIAL_FREQ,
  RIPPLE_TIME_FREQ,
  SHIMMER_AMP,
  SWEEP_AMP,
  SWEEP_SPATIAL_FREQ,
  computeAspectScale,
  computeFrameMotion,
  computeGrid,
  computeSwayWeight,
  computeWaveX,
  computeWaveY,
  hash2,
} from './motion';
import { RAMPS, mapToRampIndex } from './ramps';
import { renderAsciiText } from './textRenderer';
import { THEMES, mapToShadeIndex } from './themes';
import type { PreparedSource, RenderParams, Renderer } from './types';

export class Canvas2DRenderer implements Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private source: PreparedSource | null = null;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

  private atlas: GlyphAlphaAtlas | null = null;
  private atlasKey = '';
  private blendTable: ThemeBlendTable | null = null;
  private blendThemeKey = '';

  private frameImageData: ImageData | null = null;
  private framePixels: Uint32Array | null = null;

  private baseCanvas: HTMLCanvasElement | null = null;
  private baseCtx: CanvasRenderingContext2D | null = null;
  private glowCanvas: HTMLCanvasElement | null = null;
  private glowCtx: CanvasRenderingContext2D | null = null;

  private preToneContrast = NaN;
  private readonly preToneLut = new Float32Array(1025);
  private readonly postGammaLut = new Float32Array(1025);
  private postGammaBuilt = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context.');
    }
    this.ctx = ctx;
  }

  setSource(src: PreparedSource): void {
    this.source = src;
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.dpr = Math.min(dpr || 1, 2);
    this.viewW = Math.max(1, cssWidth);
    this.viewH = Math.max(1, cssHeight);
    const pw = Math.max(1, Math.floor(this.viewW * this.dpr));
    const ph = Math.max(1, Math.floor(this.viewH * this.dpr));
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);

    this.frameImageData = this.ctx.createImageData(pw, ph);
    this.framePixels = new Uint32Array(this.frameImageData.data.buffer);
  }

  private ensureAtlas(
    p: RenderParams,
    charW: number,
    charH: number,
    fontSize: number,
  ): GlyphAlphaAtlas {
    const key = `${p.settings.ramp}|${p.settings.cols}|${this.viewW}|${this.dpr}`;
    if (!this.atlas || this.atlasKey !== key) {
      this.atlas = buildGlyphAlphaAtlas(p.settings.ramp, charW, charH, fontSize, this.dpr);
      this.atlasKey = key;
    }
    return this.atlas;
  }

  private ensureBlendTable(p: RenderParams): ThemeBlendTable {
    if (!this.blendTable || this.blendThemeKey !== p.settings.theme) {
      this.blendTable = buildThemeBlendTable(p.settings.theme);
      this.blendThemeKey = p.settings.theme;
    }
    return this.blendTable;
  }

  private ensureToneLuts(contrast: number): void {
    if (!this.postGammaBuilt) {
      for (let i = 0; i <= 1024; i++) {
        this.postGammaLut[i] = Math.pow(i / 1024, GAMMA_POST);
      }
      this.postGammaBuilt = true;
    }
    if (this.preToneContrast === contrast) return;
    this.preToneContrast = contrast;

    const k = contrast * CONTRAST_SCALE;
    const loS = contrast !== 1 ? Math.tanh(-0.5 * k) : 0;
    const spanS = contrast !== 1 ? Math.tanh(0.5 * k) - loS : 1;

    for (let i = 0; i <= 1024; i++) {
      let lum = Math.pow(i / 1024, GAMMA_PRE);
      if (contrast !== 1) {
        lum = (Math.tanh((lum - 0.5) * k) - loS) / spanS;
      }
      this.preToneLut[i] = lum;
    }
  }

  private ensureGlowBuffers(
    pw: number,
    ph: number,
  ): {
    baseCanvas: HTMLCanvasElement;
    baseCtx: CanvasRenderingContext2D;
    glowCanvas: HTMLCanvasElement;
    glowCtx: CanvasRenderingContext2D;
  } {
    if (!this.baseCanvas || !this.baseCtx) {
      this.baseCanvas = document.createElement('canvas');
      this.baseCtx = this.baseCanvas.getContext('2d', { alpha: false })!;
    }
    if (!this.glowCanvas || !this.glowCtx) {
      this.glowCanvas = document.createElement('canvas');
      this.glowCtx = this.glowCanvas.getContext('2d', { alpha: false })!;
    }
    if (this.baseCanvas.width !== pw || this.baseCanvas.height !== ph) {
      this.baseCanvas.width = pw;
      this.baseCanvas.height = ph;
      this.glowCanvas.width = Math.max(1, pw >> 3);
      this.glowCanvas.height = Math.max(1, ph >> 3);
    }
    return {
      baseCanvas: this.baseCanvas,
      baseCtx: this.baseCtx,
      glowCanvas: this.glowCanvas,
      glowCtx: this.glowCtx,
    };
  }

  render(p: RenderParams): void {
    const pw = this.canvas.width;
    const ph = this.canvas.height;
    const theme = THEMES[p.settings.theme];

    if (!this.source || !this.frameImageData || !this.framePixels) {
      this.ctx.fillStyle = theme.background;
      this.ctx.fillRect(0, 0, pw, ph);
      return;
    }

    const grid = computeGrid(this.viewW, this.viewH, p.settings.cols);
    const atlas = this.ensureAtlas(p, grid.charW, grid.charH, grid.fontSize);
    const blend = this.ensureBlendTable(p);
    this.ensureToneLuts(p.settings.contrast);
    const preToneLut = this.preToneLut;
    const postGammaLut = this.postGammaLut;
    const pixels = this.framePixels;
    pixels.fill(blend.bgPacked);

    const ramp = RAMPS[p.settings.ramp];
    const { mapScaleX, mapScaleY } = computeAspectScale(
      this.source.width,
      this.source.height,
      this.viewW,
      this.viewH,
      p.settings.fit,
    );
    const fm = computeFrameMotion(p.t, p.settings, p.pointer);
    const zoom = Math.max(1, p.settings.zoom);
    const ripple = p.ripple;
    const hasRipple = Boolean(ripple && ripple.amp > RIPPLE_MIN_AMP);

    const strideW = atlas.strideW;
    const strideH = atlas.strideH;
    const pad = atlas.pad;
    const cellArea = atlas.cellArea;
    const alphas = atlas.alphas;
    const lut = blend.lut;
    const bgPacked = blend.bgPacked;
    const charStepX = grid.charW * this.dpr;
    const charStepY = grid.charH * this.dpr;
    const yStartPx = grid.yOffset * this.dpr;

    for (let r = 0; r < grid.rows; r++) {
      const vy = (r + 0.5) / grid.rows;
      const dyCenter = vy - 0.5;
      const dstY0 = Math.round(yStartPx + r * charStepY) - pad;
      const gyStart = dstY0 < 0 ? -dstY0 : 0;
      const gyEnd = dstY0 + strideH > ph ? ph - dstY0 : strideH;
      if (gyEnd <= gyStart) continue;

      for (let c = 0; c < grid.cols; c++) {
        const vx = (c + 0.5) / grid.cols;
        const dxCenter = vx - 0.5;

        const swayWeight = computeSwayWeight(dxCenter, dyCenter, fm.ampScale);
        const waveX = computeWaveX(vx, vy, fm, swayWeight);
        const waveY = computeWaveY(vx, vy, fm, swayWeight);

        let ripDx = 0;
        let ripDy = 0;
        if (hasRipple && ripple) {
          const rx = vx - ripple.x;
          const ry = vy - ripple.y;
          const rDist = Math.hypot(rx, ry) + 0.001;
          const pulse =
            Math.sin(rDist * RIPPLE_SPATIAL_FREQ - p.t * RIPPLE_TIME_FREQ) *
            Math.exp(-rDist * RIPPLE_DECAY) *
            ripple.amp;
          ripDx = (rx / rDist) * pulse * RIPPLE_DISPLACE_SCALE;
          ripDy = (ry / rDist) * pulse * RIPPLE_DISPLACE_SCALE;
        }

        const sx =
          0.5 +
          (dxCenter * mapScaleX) / (fm.breathZoom * zoom) +
          p.settings.panX +
          fm.driftX +
          waveX +
          ripDx;
        const sy =
          0.5 +
          (dyCenter * mapScaleY) / (fm.breathZoom * zoom) +
          p.settings.panY +
          fm.driftY +
          waveY +
          ripDy;

        const rawLum =
          p.settings.fit === 'contain' && (sx < 0 || sx > 1 || sy < 0 || sy > 1)
            ? 0
            : sampleSource(this.source, sx, sy);

        const clampedRaw = rawLum <= 0 ? 0 : rawLum >= 1 ? 1024 : (rawLum * 1024 + 0.5) | 0;
        let lum = preToneLut[clampedRaw] ?? 0;

        if (fm.ampScale > 0) {
          const lightSweep =
            Math.sin(
              (vx * fm.sweepAngleX + vy * fm.sweepAngleY) * SWEEP_SPATIAL_FREQ -
                fm.t * fm.sweepPhaseFreq,
            ) *
            SWEEP_AMP *
            fm.ampScale;
          const cellPhase = hash2(c, r) * Math.PI * 2;
          const shimmer = Math.sin(fm.t * fm.shimmerFreq + cellPhase) * SHIMMER_AMP * fm.ampScale;
          lum += lightSweep + shimmer;
        }

        if (lum < 0) lum = 0;
        else if (lum > 1) lum = 1;
        if (p.settings.invert) lum = 1 - lum;

        const shaped = postGammaLut[(lum * 1024 + 0.5) | 0] ?? 0;

        const charIdx = mapToRampIndex(shaped, ramp.length);
        if ((ramp[charIdx] ?? ' ') === ' ') continue;

        const dstX0 = Math.round(c * charStepX) - pad;
        const gxStart = dstX0 < 0 ? -dstX0 : 0;
        const gxEnd = dstX0 + strideW > pw ? pw - dstX0 : strideW;
        if (gxEnd <= gxStart) continue;

        const shadeBase = mapToShadeIndex(shaped) << 8;
        const glyphBase = charIdx * cellArea;

        for (let gy = gyStart; gy < gyEnd; gy++) {
          const dstRow = (dstY0 + gy) * pw + dstX0;
          const srcRow = glyphBase + gy * strideW;
          for (let gx = gxStart; gx < gxEnd; gx++) {
            const a = alphas[srcRow + gx] ?? 0;
            if (a > 0) {
              const idx = dstRow + gx;
              const existing = pixels[idx] ?? bgPacked;
              if (existing === bgPacked || a === 255) {
                pixels[idx] = lut[shadeBase | a] ?? bgPacked;
              } else {
                const fg = lut[shadeBase | 255] ?? bgPacked;
                const invA = 255 - a;
                const rOut = (((existing & 255) * invA + (fg & 255) * a + 127) / 255) | 0;
                const gOut =
                  ((((existing >> 8) & 255) * invA + ((fg >> 8) & 255) * a + 127) / 255) | 0;
                const bOut =
                  ((((existing >> 16) & 255) * invA + ((fg >> 16) & 255) * a + 127) / 255) | 0;
                pixels[idx] = ((255 << 24) | (bOut << 16) | (gOut << 8) | rOut) >>> 0;
              }
            }
          }
        }
      }
    }

    if (!p.settings.glow) {
      this.ctx.putImageData(this.frameImageData, 0, 0);
      return;
    }

    // Single cheap 1/8-res blur composite for smooth phosphor halo without per-cell shadowBlur
    const { baseCanvas, baseCtx, glowCanvas, glowCtx } = this.ensureGlowBuffers(pw, ph);
    baseCtx.putImageData(this.frameImageData, 0, 0);
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    this.ctx.drawImage(baseCanvas, 0, 0);

    glowCtx.drawImage(baseCanvas, 0, 0, glowCanvas.width, glowCanvas.height);
    this.ctx.globalCompositeOperation = blend.isLight ? 'multiply' : 'lighter';
    this.ctx.globalAlpha = blend.isLight ? 0.1 : 0.1;
    this.ctx.drawImage(glowCanvas, 0, 0, pw, ph);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
  }

  toText(p: RenderParams): string {
    return renderAsciiText(this.source, this.viewW, this.viewH, p);
  }
}
