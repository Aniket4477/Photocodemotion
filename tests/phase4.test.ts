import { describe, expect, it } from 'vitest';
import {
  GOVERNOR_DEGRADE_MS,
  GOVERNOR_MIN_COLS,
  GOVERNOR_RECOVER_HOLD_MS,
  GOVERNOR_RECOVER_MS,
  GOVERNOR_WINDOW,
  PerformanceGovernor,
} from '../src/render/governor';

describe('PerformanceGovernor', () => {
  it('turns glow off, steps cols down by 10 to 70, then caps at 30 fps when median > 22 ms', () => {
    const gov = new PerformanceGovernor();
    const user = { cols: 90, glow: true };

    // Fill 60 slow frames
    let now = 0;
    for (let i = 0; i < GOVERNOR_WINDOW; i++) {
      now += 30;
      gov.recordFrame(GOVERNOR_DEGRADE_MS + 4, now, user);
    }
    expect(gov.apply(user)).toEqual({ glow: false, cols: 90, fpsCap: 60 });

    // Next degrade step (>= 1000 ms later): cols 90 -> 80
    now += 1100;
    gov.recordFrame(GOVERNOR_DEGRADE_MS + 4, now, user);
    expect(gov.apply(user)).toEqual({ glow: false, cols: 80, fpsCap: 60 });

    // Next degrade step: cols 80 -> 70
    now += 1100;
    gov.recordFrame(GOVERNOR_DEGRADE_MS + 4, now, user);
    expect(gov.apply(user)).toEqual({ glow: false, cols: 70, fpsCap: 60 });

    // Final degrade step: 30 fps cap
    now += 1100;
    gov.recordFrame(GOVERNOR_DEGRADE_MS + 4, now, user);
    expect(gov.apply(user)).toEqual({ glow: false, cols: GOVERNOR_MIN_COLS, fpsCap: 30 });
  });

  it('recovers one step when median stays under 10 ms for 5 seconds and never exceeds user ceiling', () => {
    const gov = new PerformanceGovernor();
    const user = { cols: 80, glow: false };

    let now = 0;
    for (let i = 0; i < GOVERNOR_WINDOW; i++) {
      now += 30;
      gov.recordFrame(28, now, user);
    }
    expect(gov.apply(user).cols).toBe(70);

    // Warm window with fast frames (< 10 ms)
    for (let i = 0; i < GOVERNOR_WINDOW; i++) {
      now += 16;
      gov.recordFrame(GOVERNOR_RECOVER_MS - 4, now, user);
    }
    // Before 5 seconds have elapsed, still degraded
    expect(gov.apply(user).cols).toBe(70);

    // After 5 seconds under 10 ms, recovers one step back to user ceiling (80)
    now += GOVERNOR_RECOVER_HOLD_MS + 100;
    gov.recordFrame(GOVERNOR_RECOVER_MS - 4, now, user);
    expect(gov.apply(user)).toEqual({ glow: false, cols: 80, fpsCap: 60 });

    // Never exceeds user slider values even if user had glow=false
    now += GOVERNOR_RECOVER_HOLD_MS + 100;
    gov.recordFrame(4, now, user);
    expect(gov.apply(user)).toEqual({ glow: false, cols: 80, fpsCap: 60 });
  });
});
