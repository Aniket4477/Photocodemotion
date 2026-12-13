import { describe, expect, it } from 'vitest';
import { clampPan, getDefaultSettings, sanitizeSettings } from '../src/app/settings';
import { autoTuneFromSource } from '../src/image/autoTune';
import { BRIGHT_SHADES, THEMES } from '../src/render/themes';
import type { ThemeKey } from '../src/render/types';

function rgbLuminance(rgb: string): number {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(rgb);
  if (!m) return 0;
  return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
}

describe('autoTuneFromSource', () => {
  it('raises contrast on flat low-std images and picks slate on dark/mid images', () => {
    const res = autoTuneFromSource({ meanLum: 0.35, stdLum: 0.08 });
    expect(res.contrast).toBeGreaterThan(1.3);
    expect(res.theme).toBe('slate');
    expect(res.invert).toBe(false);
  });

  it('picks paper theme when mean luminance exceeds 0.6', () => {
    const res = autoTuneFromSource({ meanLum: 0.72, stdLum: 0.22 });
    expect(res.theme).toBe('paper');
    expect(res.contrast).toBeGreaterThanOrEqual(0.6);
    expect(res.contrast).toBeLessThanOrEqual(2.2);
  });
});

describe('theme lookups', () => {
  it('produces 24 monotonic shades for every theme', () => {
    for (const key of Object.keys(THEMES) as ThemeKey[]) {
      const theme = THEMES[key];
      expect(theme.colors).toHaveLength(BRIGHT_SHADES);
      const lums = theme.colors.map(rgbLuminance);
      for (let i = 1; i < lums.length; i++) {
        const prev = lums[i - 1] ?? 0;
        const curr = lums[i] ?? 0;
        if (theme.isLight) {
          expect(curr).toBeLessThanOrEqual(prev + 0.5);
        } else {
          expect(curr).toBeGreaterThanOrEqual(prev - 0.5);
        }
      }
    }
  });
});

describe('settings and pan clamping', () => {
  it('clamps pan to 0 in cover mode at 1x zoom when aspect matches', () => {
    const clamped = clampPan(0.5, -0.5, 'cover', 1, 160, 90, 1280, 720);
    expect(clamped.panX).toBeCloseTo(0, 6);
    expect(clamped.panY).toBeCloseTo(0, 6);
  });

  it('allows bounded panning when zoomed in cover mode', () => {
    const clamped = clampPan(0.8, -0.8, 'cover', 2, 160, 90, 1280, 720);
    expect(clamped.panX).toBeCloseTo(0.25, 6);
    expect(clamped.panY).toBeCloseTo(-0.25, 6);
  });

  it('defaults to contain framing on portrait viewports and cover on landscape viewports', () => {
    expect(getDefaultSettings(390, 844).fit).toBe('contain');
    expect(getDefaultSettings(390, 844).cols).toBe(90);
    expect(getDefaultSettings(1280, 720).fit).toBe('cover');
    expect(getDefaultSettings(1280, 720).cols).toBe(132);
  });

  it('sanitizes out-of-range settings safely', () => {
    const def = getDefaultSettings(1280, 720);
    const cleaned = sanitizeSettings({ cols: 999, contrast: -5, theme: 'invalid', zoom: 10 }, def);
    expect(cleaned.cols).toBe(190);
    expect(cleaned.contrast).toBe(0.6);
    expect(cleaned.theme).toBe('slate');
    expect(cleaned.zoom).toBe(3);
  });
});
