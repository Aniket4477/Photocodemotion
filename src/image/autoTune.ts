import type { PreparedSource, Settings } from '../render/types';

function roundToStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/**
 * Choose contrast, theme, and invert settings from image luminance statistics.
 * Low contrast (low stdLum) raises the contrast curve; bright images (meanLum > 0.6)
 * switch to the light Paper theme so bright backgrounds read cleanly.
 */
export function autoTuneFromSource(
  src: Pick<PreparedSource, 'meanLum' | 'stdLum'>,
): Pick<Settings, 'contrast' | 'theme' | 'invert'> {
  // Typical well-lit portraits have stdLum ~ 0.22..0.28.
  // Flat images (< 0.18) benefit from stronger S-curve contrast; punchy images get softened slightly.
  const rawContrast = 1.15 + (0.24 - src.stdLum) * 2.2;
  const clampedContrast = Math.min(2.2, Math.max(0.6, roundToStep(rawContrast, 0.05)));

  if (src.meanLum > 0.6) {
    return {
      contrast: clampedContrast,
      theme: 'paper',
      invert: false,
    };
  }

  return {
    contrast: clampedContrast,
    theme: 'slate',
    invert: false,
  };
}
