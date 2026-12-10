import { sampleSource } from '../image/prepareSource';
import {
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
import type { PreparedSource, RenderParams } from './types';

export function renderAsciiText(
  source: PreparedSource | null,
  viewW: number,
  viewH: number,
  p: RenderParams,
): string {
  if (!source) return '';

  const grid = computeGrid(viewW, viewH, p.settings.cols);
  const ramp = RAMPS[p.settings.ramp];
  const { mapScaleX, mapScaleY } = computeAspectScale(
    source.width,
    source.height,
    viewW,
    viewH,
    p.settings.fit,
  );
  const fm = computeFrameMotion(p.t, p.settings, p.pointer);
  const zoom = Math.max(1, p.settings.zoom);

  const lines: string[] = new Array(grid.rows);
  for (let r = 0; r < grid.rows; r++) {
    const vy = (r + 0.5) / grid.rows;
    const dyCenter = vy - 0.5;
    let rowChars = '';

    for (let c = 0; c < grid.cols; c++) {
      const vx = (c + 0.5) / grid.cols;
      const dxCenter = vx - 0.5;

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
          : sampleSource(source, sx, sy);

      const shaped = applyToneCurve(
        rawLum,
        p.settings.contrast,
        vx,
        vy,
        c,
        r,
        fm,
        p.settings.invert,
      );

      const charIdx = mapToRampIndex(shaped, ramp.length);
      rowChars += ramp[charIdx] ?? ' ';
    }

    lines[r] = rowChars;
  }

  return lines.join('\n');
}
