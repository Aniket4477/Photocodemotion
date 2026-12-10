import { Canvas2DRenderer } from '../render/canvas2d';
import type { PreparedSource, Settings } from '../render/types';

export interface StepFramesOptions {
  readonly source: PreparedSource;
  readonly settings: Settings;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly loopSeconds: number;
  readonly signal?: AbortSignal;
  readonly onFrame: (
    canvas: HTMLCanvasElement,
    frameIndex: number,
    totalFrames: number,
    timestampUs: number,
  ) => Promise<void> | void;
}

/** Yield via setTimeout so offline exports continue even if the browser tab is hidden. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/**
 * Deterministic offline frame stepper: renders N = T * fps frames at t = (i / N) * T
 * into a single reused offscreen canvas so frame N flows seamlessly into frame 0.
 */
export async function stepDeterministicFrames(options: StepFramesOptions): Promise<void> {
  const { source, settings, width, height, fps, loopSeconds, signal, onFrame } = options;
  const totalFrames = Math.max(1, Math.round(loopSeconds * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  const offscreen = document.createElement('canvas');
  const renderer = new Canvas2DRenderer(offscreen);
  renderer.setSource(source);
  renderer.resize(width, height, 1);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }

      const t = (i / totalFrames) * loopSeconds;
      renderer.render({
        t,
        settings: { ...settings, loop: true, loopSeconds: settings.loopSeconds },
        pointer: { x: 0, y: 0 },
      });

      await onFrame(offscreen, i, totalFrames, i * frameDurationUs);
      await yieldToEventLoop();
    }
  } finally {
    offscreen.width = 0;
    offscreen.height = 0;
  }
}
