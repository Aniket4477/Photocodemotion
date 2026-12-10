import type { RampKey } from './types';

export const RAMPS: Record<RampKey, string> = {
  classic: ' .:-=+*#%@',
  smooth: ' .:-~=+*#%@',
  detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  binary: ' .:+01',
};

/**
 * Map a shaped luminance value in [0, 1] to a valid character index in the ramp.
 * Clamps out-of-range values so callers never read undefined characters.
 */
export function mapToRampIndex(shaped: number, rampLength: number): number {
  if (rampLength <= 1) return 0;
  const clamped = Math.min(1, Math.max(0, shaped));
  return Math.round(clamped * (rampLength - 1));
}
