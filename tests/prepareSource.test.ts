import { describe, expect, it } from 'vitest';
import { prepareSourceFromRgba, sampleSource } from '../src/image/prepareSource';

function makeSolidRgba(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    data[p + 3] = 255;
  }
  return data;
}

describe('prepareSourceFromRgba', () => {
  it('handles an all-black image with no NaN values', () => {
    const src = prepareSourceFromRgba(makeSolidRgba(8, 8, 0, 0, 0), 8, 8);
    expect(src.meanLum).toBe(0);
    expect(src.stdLum).toBe(0);
    for (const v of src.lum) {
      expect(Number.isNaN(v)).toBe(false);
      expect(v).toBe(0);
    }
    for (const e of src.edge) {
      expect(Number.isNaN(e)).toBe(false);
      expect(e).toBe(0);
    }
  });

  it('handles an all-white image with no NaN values', () => {
    const src = prepareSourceFromRgba(makeSolidRgba(8, 8, 255, 255, 255), 8, 8);
    expect(src.meanLum).toBeCloseTo(1, 5);
    expect(src.stdLum).toBeCloseTo(0, 5);
    for (const v of src.lum) {
      expect(Number.isNaN(v)).toBe(false);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('stretches a narrow gradient using the 0.25 span floor and percentile bounds', () => {
    const w = 16;
    const h = 16;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const val = i < 128 ? 50 : 210;
      const p = i * 4;
      data[p] = val;
      data[p + 1] = val;
      data[p + 2] = val;
      data[p + 3] = 255;
    }
    const src = prepareSourceFromRgba(data, w, h);
    expect(src.lum[0]).toBeLessThan(0.01);
    expect(src.lum[w * h - 1]).toBe(1);
  });
});

describe('sampleSource', () => {
  it('clamps out-of-bounds coordinates cleanly without NaN', () => {
    const src = prepareSourceFromRgba(makeSolidRgba(4, 4, 128, 128, 128), 4, 4);
    for (const [nx, ny] of [
      [-5, -5],
      [0, 0],
      [0.5, 0.5],
      [1, 1],
      [3.5, 9.2],
    ] as const) {
      const val = sampleSource(src, nx, ny);
      expect(Number.isFinite(val)).toBe(true);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
  });

  it('handles a 1x1 source without out-of-bounds reads', () => {
    const src = prepareSourceFromRgba(makeSolidRgba(1, 1, 200, 200, 200), 1, 1);
    const val = sampleSource(src, 0.5, 0.5);
    expect(Number.isFinite(val)).toBe(true);
  });
});
