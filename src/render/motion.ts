import type { FitMode, Settings } from './types';

// Exact grid & typography constants from reference/index.html
export const CELL_ASPECT_RATIO = 1.72;
export const FONT_SIZE_RATIO = 0.96;
export const MIN_FONT_SIZE_PX = 7;
export const FONT_STACK = '"Cascadia Mono", "Consolas", "Courier New", monospace';

// Exact motion constants from reference/index.html
export const BREATH_AMP = 0.016;
export const BREATH_FREQ = 1.15;

export const DRIFT_X_AMP = 0.008;
export const DRIFT_X_FREQ = 0.72;
export const DRIFT_Y_AMP = 0.006;
export const DRIFT_Y_FREQ = 0.58;

export const WAVE_X_AMP_1 = 0.0045;
export const WAVE_X_VY_1 = 7.5;
export const WAVE_X_VX_1 = 2.4;
export const WAVE_X_FREQ_1 = 2.1;
export const WAVE_X_AMP_2 = 0.0018;
export const WAVE_X_VY_2 = 14.0;
export const WAVE_X_FREQ_2 = 3.1;

export const WAVE_Y_AMP_1 = 0.004;
export const WAVE_Y_VX_1 = 6.5;
export const WAVE_Y_VY_1 = 2.0;
export const WAVE_Y_FREQ_1 = 1.7;
export const WAVE_Y_AMP_2 = 0.0015;
export const WAVE_Y_VX_2 = 13.0;
export const WAVE_Y_FREQ_2 = 2.6;

export const SWEEP_DIR_FREQ = 0.45;
export const SWEEP_SPATIAL_FREQ = 4.2;
export const SWEEP_PHASE_FREQ = 1.6;
export const SWEEP_AMP = 0.036;

export const SHIMMER_FREQ = 4.4;
export const SHIMMER_AMP = 0.022;

export const RIPPLE_SPATIAL_FREQ = 28;
export const RIPPLE_TIME_FREQ = 9;
export const RIPPLE_DECAY = 5;
export const RIPPLE_DISPLACE_SCALE = 0.025;
export const RIPPLE_MIN_AMP = 0.002;

export const POINTER_DRIFT_X = 0.025;
export const POINTER_DRIFT_Y = 0.022;

export const RADIAL_BASE = 0.35;
export const RADIAL_SLOPE = 0.65;
export const RADIAL_SCALE = 1.6;

// Tone shaping constants from reference/index.html
export const GAMMA_PRE = 1.35;
export const CONTRAST_SCALE = 2.2;
export const GAMMA_POST = 1.08;

export interface GridMetrics {
  readonly cols: number;
  readonly rows: number;
  readonly charW: number;
  readonly charH: number;
  readonly yOffset: number;
  readonly fontSize: number;
}

export interface FrameMotion {
  readonly t: number;
  readonly motionEnabled: boolean;
  readonly ampScale: number;
  readonly breathZoom: number;
  readonly driftX: number;
  readonly driftY: number;
  readonly sweepAngleX: number;
  readonly sweepAngleY: number;
  readonly breathFreq: number;
  readonly driftXFreq: number;
  readonly driftYFreq: number;
  readonly waveXFreq1: number;
  readonly waveXFreq2: number;
  readonly waveYFreq1: number;
  readonly waveYFreq2: number;
  readonly sweepDirFreq: number;
  readonly sweepPhaseFreq: number;
  readonly shimmerFreq: number;
}

export function computeGrid(viewW: number, viewH: number, cols: number): GridMetrics {
  const charW = viewW / cols;
  // Monospace cells are taller than wide; 1.72 matches the reference proportions.
  const charH = charW * CELL_ASPECT_RATIO;
  const rows = Math.ceil(viewH / charH);
  const yOffset = (viewH - rows * charH) * 0.5;
  const fontSize = Math.max(MIN_FONT_SIZE_PX, charH * FONT_SIZE_RATIO);
  return { cols, rows, charW, charH, yOffset, fontSize };
}

/**
 * Snap an angular frequency omega to an exact integer harmonic of 2*PI / loopSeconds
 * so that sin/cos terms return to their exact t=0 value at t=loopSeconds.
 */
export function snapFrequency(omega: number, loopSeconds: number): number {
  const base = (Math.PI * 2) / loopSeconds;
  const k = Math.max(1, Math.round(omega / base));
  return k * base;
}

export function computeFrameMotion(
  t: number,
  settings: Pick<Settings, 'motion' | 'loop' | 'loopSeconds'>,
  pointer: { x: number; y: number },
): FrameMotion {
  const motionEnabled = settings.motion > 0;
  // In classic mode, Motion scales the clock speed externally and amplitude is 1.
  // In loop mode, Motion scales amplitude so loop duration T stays fixed.
  const ampScale = settings.loop ? settings.motion : motionEnabled ? 1 : 0;

  const freq = (omega: number): number =>
    settings.loop ? snapFrequency(omega, settings.loopSeconds) : omega;

  const breathFreq = freq(BREATH_FREQ);
  const driftXFreq = freq(DRIFT_X_FREQ);
  const driftYFreq = freq(DRIFT_Y_FREQ);
  const waveXFreq1 = freq(WAVE_X_FREQ_1);
  const waveXFreq2 = freq(WAVE_X_FREQ_2);
  const waveYFreq1 = freq(WAVE_Y_FREQ_1);
  const waveYFreq2 = freq(WAVE_Y_FREQ_2);
  const sweepDirFreq = freq(SWEEP_DIR_FREQ);
  const sweepPhaseFreq = freq(SWEEP_PHASE_FREQ);
  const shimmerFreq = freq(SHIMMER_FREQ);

  const breathZoom = 1 + BREATH_AMP * Math.sin(t * breathFreq) * ampScale;
  const driftX = DRIFT_X_AMP * Math.sin(t * driftXFreq) * ampScale + pointer.x * POINTER_DRIFT_X;
  const driftY = DRIFT_Y_AMP * Math.cos(t * driftYFreq) * ampScale + pointer.y * POINTER_DRIFT_Y;

  return {
    t,
    motionEnabled,
    ampScale,
    breathZoom,
    driftX,
    driftY,
    sweepAngleX: Math.cos(t * sweepDirFreq),
    sweepAngleY: Math.sin(t * sweepDirFreq),
    breathFreq,
    driftXFreq,
    driftYFreq,
    waveXFreq1,
    waveXFreq2,
    waveYFreq1,
    waveYFreq2,
    sweepDirFreq,
    sweepPhaseFreq,
    shimmerFreq,
  };
}

export function computeAspectScale(
  srcWidth: number,
  srcHeight: number,
  viewW: number,
  viewH: number,
  fit: FitMode,
): { mapScaleX: number; mapScaleY: number } {
  const imgAspect = srcWidth / srcHeight;
  const viewAspect = viewW / viewH;

  if (fit === 'contain') {
    if (viewAspect > imgAspect) {
      return { mapScaleX: viewAspect / imgAspect, mapScaleY: 1 };
    }
    return { mapScaleX: 1, mapScaleY: imgAspect / viewAspect };
  }

  // Cover-style mapping: fills the viewport edge-to-edge
  if (viewAspect > imgAspect) {
    return { mapScaleX: 1, mapScaleY: imgAspect / viewAspect };
  }
  return { mapScaleX: viewAspect / imgAspect, mapScaleY: 1 };
}

/** Deterministic per-cell pseudo-noise in [0, 1) for organic shimmer. */
export function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function computeSwayWeight(dxCenter: number, dyCenter: number, ampScale: number): number {
  if (ampScale <= 0) return 0;
  // Center eyes move less than outer hair/edges so gaze stays sharp.
  const radial = Math.min(1, Math.sqrt(dxCenter * dxCenter + dyCenter * dyCenter) * RADIAL_SCALE);
  return (RADIAL_BASE + RADIAL_SLOPE * radial) * ampScale;
}

export function computeWaveX(vx: number, vy: number, fm: FrameMotion, swayWeight: number): number {
  if (swayWeight === 0) return 0;
  return (
    (Math.sin(vy * WAVE_X_VY_1 - fm.t * fm.waveXFreq1 + vx * WAVE_X_VX_1) * WAVE_X_AMP_1 +
      Math.sin(vy * WAVE_X_VY_2 + fm.t * fm.waveXFreq2) * WAVE_X_AMP_2) *
    swayWeight
  );
}

export function computeWaveY(vx: number, vy: number, fm: FrameMotion, swayWeight: number): number {
  if (swayWeight === 0) return 0;
  return (
    (Math.cos(vx * WAVE_Y_VX_1 - fm.t * fm.waveYFreq1 + vy * WAVE_Y_VY_1) * WAVE_Y_AMP_1 +
      Math.sin(vx * WAVE_Y_VX_2 - fm.t * fm.waveYFreq2) * WAVE_Y_AMP_2) *
    swayWeight
  );
}

export function applyToneCurve(
  rawLum: number,
  contrast: number,
  vx: number,
  vy: number,
  col: number,
  row: number,
  fm: FrameMotion,
  invert: boolean,
): number {
  let lum = Math.min(1, Math.max(0, rawLum));

  // Pre-gamma + tanh S-curve keep midtones sculptural without flattening highlights.
  lum = Math.pow(lum, GAMMA_PRE);
  if (contrast !== 1) {
    const k = contrast * CONTRAST_SCALE;
    const loS = Math.tanh(-0.5 * k);
    const hiS = Math.tanh(0.5 * k);
    lum = (Math.tanh((lum - 0.5) * k) - loS) / (hiS - loS);
  }

  if (fm.ampScale > 0) {
    const lightSweep =
      Math.sin(
        (vx * fm.sweepAngleX + vy * fm.sweepAngleY) * SWEEP_SPATIAL_FREQ - fm.t * fm.sweepPhaseFreq,
      ) *
      SWEEP_AMP *
      fm.ampScale;
    const cellPhase = hash2(col, row) * Math.PI * 2;
    const shimmer = Math.sin(fm.t * fm.shimmerFreq + cellPhase) * SHIMMER_AMP * fm.ampScale;
    lum += lightSweep + shimmer;
  }

  lum = Math.min(1, Math.max(0, lum));
  if (invert) lum = 1 - lum;

  return Math.pow(lum, GAMMA_POST);
}

export interface MotionTerms {
  readonly breathZoom: number;
  readonly driftX: number;
  readonly driftY: number;
  readonly waveX: number;
  readonly waveY: number;
  readonly sweepAngleX: number;
  readonly sweepAngleY: number;
  readonly lightSweep: number;
  readonly shimmer: number;
}

/**
 * Evaluate every motion oscillator at time t for a single cell.
 * Exposed cleanly for unit tests verifying exact periodicity: motionAt(0) === motionAt(T).
 */
export function motionAt(
  t: number,
  settings: Pick<Settings, 'motion' | 'loop' | 'loopSeconds'>,
  pointer: { x: number; y: number },
  vx: number,
  vy: number,
  col: number,
  row: number,
): MotionTerms {
  const fm = computeFrameMotion(t, settings, pointer);
  const sway = computeSwayWeight(vx - 0.5, vy - 0.5, fm.ampScale);
  const lightSweep =
    fm.ampScale > 0
      ? Math.sin(
          (vx * fm.sweepAngleX + vy * fm.sweepAngleY) * SWEEP_SPATIAL_FREQ -
            fm.t * fm.sweepPhaseFreq,
        ) *
        SWEEP_AMP *
        fm.ampScale
      : 0;
  const shimmer =
    fm.ampScale > 0
      ? Math.sin(fm.t * fm.shimmerFreq + hash2(col, row) * Math.PI * 2) * SHIMMER_AMP * fm.ampScale
      : 0;

  return {
    breathZoom: fm.breathZoom,
    driftX: fm.driftX,
    driftY: fm.driftY,
    waveX: computeWaveX(vx, vy, fm, sway),
    waveY: computeWaveY(vx, vy, fm, sway),
    sweepAngleX: fm.sweepAngleX,
    sweepAngleY: fm.sweepAngleY,
    lightSweep,
    shimmer,
  };
}
