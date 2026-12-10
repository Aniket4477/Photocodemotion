import type { Settings } from './types';

export const GOVERNOR_WINDOW = 60;
export const GOVERNOR_DEGRADE_MS = 22;
export const GOVERNOR_RECOVER_MS = 10;
export const GOVERNOR_RECOVER_HOLD_MS = 5000;
export const GOVERNOR_MIN_COLS = 70;
export const GOVERNOR_COL_STEP = 10;

export interface GovernorOutput {
  readonly glow: boolean;
  readonly cols: number;
  readonly fpsCap: 30 | 60;
}

/**
 * Tracks the median of the last 60 frame durations.
 * When median > 22 ms: turns glow off, then steps cols down by 10 to 70, then caps at 30 fps.
 * When median stays < 10 ms for 5 seconds: recovers one step toward the user's slider ceiling.
 */
export class PerformanceGovernor {
  private readonly samples: number[] = [];
  private degradeLevel = 0;
  private belowRecoverSinceMs: number | null = null;
  private lastDegradeAtMs = -Infinity;

  private maxDegradeLevel(userSettings: Pick<Settings, 'cols' | 'glow'>): number {
    const glowSteps = userSettings.glow ? 1 : 0;
    const colSteps = Math.max(
      0,
      Math.ceil((userSettings.cols - GOVERNOR_MIN_COLS) / GOVERNOR_COL_STEP),
    );
    return glowSteps + colSteps + 1; // +1 for 30 fps cap
  }

  reset(): void {
    this.samples.length = 0;
    this.degradeLevel = 0;
    this.belowRecoverSinceMs = null;
    this.lastDegradeAtMs = -Infinity;
  }

  recordFrame(
    frameDurationMs: number,
    nowMs: number,
    userSettings: Pick<Settings, 'cols' | 'glow'>,
  ): void {
    this.samples.push(frameDurationMs);
    if (this.samples.length > GOVERNOR_WINDOW) {
      this.samples.shift();
    }
    if (this.samples.length < GOVERNOR_WINDOW) {
      return;
    }

    const median = this.medianMs();
    const maxLevel = this.maxDegradeLevel(userSettings);
    this.degradeLevel = Math.min(this.degradeLevel, maxLevel);

    if (median > GOVERNOR_DEGRADE_MS) {
      this.belowRecoverSinceMs = null;
      // Step down at most once per 1s window so a single slow window doesn't collapse immediately.
      if (nowMs - this.lastDegradeAtMs >= 1000 && this.degradeLevel < maxLevel) {
        this.degradeLevel++;
        this.lastDegradeAtMs = nowMs;
      }
      return;
    }

    if (median < GOVERNOR_RECOVER_MS && this.degradeLevel > 0) {
      if (this.belowRecoverSinceMs === null) {
        this.belowRecoverSinceMs = nowMs;
      } else if (nowMs - this.belowRecoverSinceMs >= GOVERNOR_RECOVER_HOLD_MS) {
        this.degradeLevel--;
        this.belowRecoverSinceMs = nowMs;
      }
    } else {
      this.belowRecoverSinceMs = null;
    }
  }

  medianMs(): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) * 0.5;
  }

  apply(userSettings: Pick<Settings, 'cols' | 'glow'>): GovernorOutput {
    let remaining = this.degradeLevel;
    let glow = userSettings.glow;
    let cols = userSettings.cols;
    let fpsCap: 30 | 60 = 60;

    if (remaining > 0 && glow) {
      glow = false;
      remaining--;
    }

    while (remaining > 0 && cols > GOVERNOR_MIN_COLS) {
      cols = Math.max(GOVERNOR_MIN_COLS, cols - GOVERNOR_COL_STEP);
      remaining--;
    }

    if (remaining > 0) {
      fpsCap = 30;
    }

    return { glow, cols, fpsCap };
  }
}
