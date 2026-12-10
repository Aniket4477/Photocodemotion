import { describe, expect, it } from 'vitest';
import { buildExportFilename } from '../src/export/filename';
import {
  buildThemeGifPalette,
  computeGifDimensions,
  estimateGifSizeBytes,
} from '../src/export/gif';
import { computePngDimensions, MAX_PNG_AREA, MAX_PNG_SIDE } from '../src/export/png';
import { trimTrailingSpacesPerLine } from '../src/export/text';
import { computeVideoDimensions } from '../src/export/video';
import { motionAt } from '../src/render/motion';
import type { LoopSeconds } from '../src/render/types';

describe('motionAt seamless looping', () => {
  const loopLengths: LoopSeconds[] = [4, 6, 8, 12];
  const samplePoints = [
    { vx: 0.15, vy: 0.25, col: 12, row: 7 },
    { vx: 0.5, vy: 0.5, col: 66, row: 21 },
    { vx: 0.88, vy: 0.82, col: 118, row: 38 },
  ];

  for (const T of loopLengths) {
    it(`satisfies motionAt(0) === motionAt(${T}) within 1e-9 for all terms`, () => {
      const settings = { motion: 1.0, loop: true, loopSeconds: T };
      const pointer = { x: 0, y: 0 };

      for (const pt of samplePoints) {
        const a = motionAt(0, settings, pointer, pt.vx, pt.vy, pt.col, pt.row);
        const b = motionAt(T, settings, pointer, pt.vx, pt.vy, pt.col, pt.row);

        expect(Math.abs(a.breathZoom - b.breathZoom)).toBeLessThan(1e-9);
        expect(Math.abs(a.driftX - b.driftX)).toBeLessThan(1e-9);
        expect(Math.abs(a.driftY - b.driftY)).toBeLessThan(1e-9);
        expect(Math.abs(a.waveX - b.waveX)).toBeLessThan(1e-9);
        expect(Math.abs(a.waveY - b.waveY)).toBeLessThan(1e-9);
        expect(Math.abs(a.sweepAngleX - b.sweepAngleX)).toBeLessThan(1e-9);
        expect(Math.abs(a.sweepAngleY - b.sweepAngleY)).toBeLessThan(1e-9);
        expect(Math.abs(a.lightSweep - b.lightSweep)).toBeLessThan(1e-9);
        expect(Math.abs(a.shimmer - b.shimmer)).toBeLessThan(1e-9);
      }
    });
  }
});

describe('export helpers', () => {
  it('formats filenames as ascii-portrait-YYYYMMDD-HHMM.ext', () => {
    const d = new Date(2026, 11, 10, 9, 5);
    expect(buildExportFilename('mp4', d)).toBe('ascii-portrait-20261210-0905.mp4');
  });

  it('caps PNG dimensions at 8192 px longest side and 16 MP area', () => {
    const dims = computePngDimensions(3000, 2000, 4);
    expect(Math.max(dims.width, dims.height)).toBeLessThanOrEqual(MAX_PNG_SIDE);
    expect(dims.width * dims.height).toBeLessThanOrEqual(MAX_PNG_AREA);
  });

  it('trims trailing spaces per line for plain text export', () => {
    expect(trimTrailingSpacesPerLine('@@   \n##  \n.')).toBe('@@\n##\n.');
  });

  it('computes video dimensions for all aspect presets with even original dims', () => {
    expect(computeVideoDimensions('1:1', 1280, 720)).toEqual({ width: 1080, height: 1080 });
    expect(computeVideoDimensions('4:5', 1280, 720)).toEqual({ width: 1080, height: 1350 });
    expect(computeVideoDimensions('9:16', 1280, 720)).toEqual({ width: 1080, height: 1920 });
    expect(computeVideoDimensions('16:9', 1280, 720)).toEqual({ width: 1280, height: 720 });
    const orig = computeVideoDimensions('original', 1281, 721);
    expect(orig.width % 2).toBe(0);
    expect(orig.height % 2).toBe(0);
  });

  it('caps GIF width at 600 px and builds a 25-color fixed theme palette', () => {
    const dims = computeGifDimensions(1440, 900, 900);
    expect(dims.width).toBe(600);
    expect(dims.height).toBe(375);
    expect(buildThemeGifPalette('slate')).toHaveLength(25);
    expect(estimateGifSizeBytes(480, 300, 8)).toBeLessThan(8 * 1024 * 1024);
  });
});
