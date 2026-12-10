import { sampleSource } from '../image/prepareSource';
import {
  FONT_STACK,
  RIPPLE_DECAY,
  RIPPLE_DISPLACE_SCALE,
  RIPPLE_MIN_AMP,
  RIPPLE_SPATIAL_FREQ,
  RIPPLE_TIME_FREQ,
  applyToneCurve,
  computeAspectScale,
  computeFrameMotion,
  computeGrid,
  computeSwayWeight,
  computeWaveX,
  computeWaveY,
} from './motion';
import { RAMPS, mapToRampIndex } from './ramps';
import { THEMES, mapToShadeIndex } from './themes';
import type { PreparedSource, RenderParams, Renderer } from './types';

export class Canvas2DRenderer implements Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private source: PreparedSource | null = null;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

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
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private evaluateCell(
    c: number,
    r: number,
    cols: number,
    rows: number,
    src: PreparedSource,
    mapScaleX: number,
    mapScaleY: number,
    fm: ReturnType<typeof computeFrameMotion>,
    p: RenderParams,
    ramp: string,
  ): { ch: string; shadeIdx: number } {
    const vx = (c + 0.5) / cols;
    const vy = (r + 0.5) / rows;
    const dxCenter = vx - 0.5;
    const dyCenter = vy - 0.5;

    const swayWeight = computeSwayWeight(dxCenter, dyCenter, fm.ampScale);
    const waveX = computeWaveX(vx, vy, fm, swayWeight);
    const waveY = computeWaveY(vx, vy, fm, swayWeight);

    let ripDx = 0;
    let ripDy = 0;
    const ripple = p.ripple;
    if (ripple && ripple.amp > RIPPLE_MIN_AMP) {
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

    const zoom = Math.max(1, p.settings.zoom);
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
        : sampleSource(src, sx, sy);

    const shaped = applyToneCurve(rawLum, p.settings.contrast, vx, vy, c, r, fm, p.settings.invert);

    const charIdx = mapToRampIndex(shaped, ramp.length);
    const ch = ramp[charIdx] ?? ' ';
    const shadeIdx = mapToShadeIndex(shaped);
    return { ch, shadeIdx };
  }

  render(p: RenderParams): void {
    const theme = THEMES[p.settings.theme];
    this.ctx.fillStyle = theme.background;
    this.ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (!this.source) return;

    const grid = computeGrid(this.viewW, this.viewH, p.settings.cols);
    const ramp = RAMPS[p.settings.ramp];
    const { mapScaleX, mapScaleY } = computeAspectScale(
      this.source.width,
      this.source.height,
      this.viewW,
      this.viewH,
      p.settings.fit,
    );
    const fm = computeFrameMotion(p.t, p.settings, p.pointer);

    this.ctx.font = `600 ${grid.fontSize.toFixed(1)}px ${FONT_STACK}`;
    this.ctx.textBaseline = 'top';
    this.ctx.textAlign = 'left';

    if (p.settings.glow) {
      this.ctx.shadowColor = theme.glowColor;
      this.ctx.shadowBlur = Math.max(2, grid.charW * 0.65);
    } else {
      this.ctx.shadowBlur = 0;
    }

    for (let r = 0; r < grid.rows; r++) {
      const py = grid.yOffset + r * grid.charH;
      for (let c = 0; c < grid.cols; c++) {
        const { ch, shadeIdx } = this.evaluateCell(
          c,
          r,
          grid.cols,
          grid.rows,
          this.source,
          mapScaleX,
          mapScaleY,
          fm,
          p,
          ramp,
        );
        if (ch !== ' ') {
          this.ctx.fillStyle = theme.colors[shadeIdx] ?? theme.colors[0] ?? '#ffffff';
          this.ctx.fillText(ch, c * grid.charW, py);
        }
      }
    }

    this.ctx.shadowBlur = 0;
  }

  toText(p: RenderParams): string {
    if (!this.source) return '';

    const grid = computeGrid(this.viewW, this.viewH, p.settings.cols);
    const ramp = RAMPS[p.settings.ramp];
    const { mapScaleX, mapScaleY } = computeAspectScale(
      this.source.width,
      this.source.height,
      this.viewW,
      this.viewH,
      p.settings.fit,
    );
    const fm = computeFrameMotion(p.t, p.settings, p.pointer);

    const lines: string[] = new Array(grid.rows);
    for (let r = 0; r < grid.rows; r++) {
      let rowChars = '';
      for (let c = 0; c < grid.cols; c++) {
        const { ch } = this.evaluateCell(
          c,
          r,
          grid.cols,
          grid.rows,
          this.source,
          mapScaleX,
          mapScaleY,
          fm,
          p,
          ramp,
        );
        rowChars += ch;
      }
      lines[r] = rowChars;
    }

    return lines.join('\n');
  }
}
