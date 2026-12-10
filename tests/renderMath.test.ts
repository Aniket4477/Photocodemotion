import { describe, expect, it } from 'vitest';
import { applyToneCurve, computeFrameMotion, computeGrid } from '../src/render/motion';
import { RAMPS, mapToRampIndex } from '../src/render/ramps';
import { BRIGHT_SHADES, THEMES, mapToShadeIndex } from '../src/render/themes';

describe('ramps and shades', () => {
  it('maps 0 to index 0 and 1 to the last character index', () => {
    const ramp = RAMPS.classic;
    expect(mapToRampIndex(0, ramp.length)).toBe(0);
    expect(mapToRampIndex(-0.5, ramp.length)).toBe(0);
    expect(mapToRampIndex(1, ramp.length)).toBe(ramp.length - 1);
    expect(mapToRampIndex(1.7, ramp.length)).toBe(ramp.length - 1);
  });

  it('maps shade indices cleanly across [0, BRIGHT_SHADES - 1]', () => {
    expect(mapToShadeIndex(0)).toBe(0);
    expect(mapToShadeIndex(1)).toBe(BRIGHT_SHADES - 1);
    expect(THEMES.slate.colors).toHaveLength(BRIGHT_SHADES);
  });
});

describe('motion and grid', () => {
  it('matches reference grid dimensions at 1280x720 and 132 columns', () => {
    const grid = computeGrid(1280, 720, 132);
    expect(grid.cols).toBe(132);
    expect(grid.charW).toBeCloseTo(1280 / 132, 6);
    expect(grid.charH).toBeCloseTo((1280 / 132) * 1.72, 6);
    expect(grid.rows).toBe(Math.ceil(720 / grid.charH));
  });

  it('produces zero driftX and unit breathZoom at t=0 with zero pointer', () => {
    const fm = computeFrameMotion(0, { motion: 1.15, loop: false, loopSeconds: 8 }, { x: 0, y: 0 });
    expect(fm.breathZoom).toBe(1);
    expect(fm.driftX).toBe(0);
    expect(fm.driftY).toBeCloseTo(0.006, 9);
  });

  it('keeps applyToneCurve within [0, 1]', () => {
    const fm = computeFrameMotion(0, { motion: 1.15, loop: false, loopSeconds: 8 }, { x: 0, y: 0 });
    expect(applyToneCurve(-0.2, 1.15, 0.5, 0.5, 10, 10, fm, false)).toBeGreaterThanOrEqual(0);
    expect(applyToneCurve(1.4, 1.15, 0.5, 0.5, 10, 10, fm, false)).toBeLessThanOrEqual(1);
  });
});
