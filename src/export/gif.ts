import type { RgbTriplet } from 'gifenc';
import { THEMES } from '../render/themes';
import type { PreparedSource, Settings, ThemeKey } from '../render/types';
import { buildExportFilename, downloadBlob } from './filename';
import { stepDeterministicFrames } from './frameStepper';

export const GIF_MAX_WIDTH = 600;
export const GIF_FPS = 15;

export interface GifExportOptions {
  readonly source: PreparedSource;
  readonly settings: Settings;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly maxWidth?: number;
  readonly loopSeconds: 4 | 6 | 8 | 12;
  readonly signal?: AbortSignal;
  readonly onProgress?: (fraction: number) => void;
}

export function computeGifDimensions(
  stageWidth: number,
  stageHeight: number,
  maxWidth = GIF_MAX_WIDTH,
): { width: number; height: number } {
  const clampedMax = Math.min(GIF_MAX_WIDTH, Math.max(120, Math.round(maxWidth)));
  const width = Math.min(clampedMax, Math.max(120, Math.round(stageWidth)));
  const height = Math.max(80, Math.round((width / Math.max(1, stageWidth)) * stageHeight));
  return { width, height };
}

/**
 * Rough size estimate before encoding (conservative LZW compression ratio for crisp text on flat bg).
 */
export function estimateGifSizeBytes(width: number, height: number, loopSeconds: number): number {
  const frames = Math.max(1, Math.round(loopSeconds * GIF_FPS));
  // 5-bit indexed pixels (~0.18 bytes per pixel after LZW on sparse dark ASCII scenes)
  return Math.round(width * height * frames * 0.18);
}

function parseColor(color: string): RgbTriplet {
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(color);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return [255, 255, 255];
}

export function buildThemeGifPalette(themeKey: ThemeKey): RgbTriplet[] {
  const theme = THEMES[themeKey];
  return [parseColor(theme.background), ...theme.colors.map(parseColor)];
}

export async function exportLoopingGif(options: GifExportOptions): Promise<Blob> {
  const { width, height } = computeGifDimensions(
    options.stageWidth,
    options.stageHeight,
    options.maxWidth ?? GIF_MAX_WIDTH,
  );
  const palette = buildThemeGifPalette(options.settings.theme);
  const delayMs = Math.round(1000 / GIF_FPS);

  const worker = new Worker(new URL('./gifWorker.ts', import.meta.url), { type: 'module' });

  const abortHandler = (): void => {
    worker.terminate();
  };
  options.signal?.addEventListener('abort', abortHandler, { once: true });

  const waitMessage = (expectedType: string): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const onMsg = (e: MessageEvent<Record<string, unknown>>): void => {
        if (e.data?.type === expectedType) {
          cleanup();
          resolve(e.data);
        }
      };
      const onErr = (e: ErrorEvent): void => {
        cleanup();
        reject(new Error(e.message || 'GIF worker failed.'));
      };
      const onAbort = (): void => {
        cleanup();
        reject(new DOMException('Export cancelled', 'AbortError'));
      };
      const cleanup = (): void => {
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        options.signal?.removeEventListener('abort', onAbort);
      };
      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onErr);
      options.signal?.addEventListener('abort', onAbort, { once: true });
    });

  try {
    const readyPromise = waitMessage('ready');
    worker.postMessage({ type: 'init', width, height, delayMs, palette });
    await readyPromise;

    await stepDeterministicFrames({
      source: options.source,
      // Spec 5.5: GIF uses glow off and fixed palette
      settings: { ...options.settings, glow: false },
      width,
      height,
      fps: GIF_FPS,
      loopSeconds: options.loopSeconds,
      signal: options.signal,
      onFrame: async (canvas, index, total) => {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Could not read GIF frame pixels.');
        const { data } = ctx.getImageData(0, 0, width, height);
        const frameBuffer = data.buffer.slice(0);
        const ack = waitMessage('frame-done');
        worker.postMessage({ type: 'frame', rgbaBuffer: frameBuffer }, [frameBuffer]);
        await ack;
        options.onProgress?.((index + 1) / total);
      },
    });

    const donePromise = waitMessage('done');
    worker.postMessage({ type: 'finish' });
    const doneData = await donePromise;
    const buffer = doneData.buffer as ArrayBuffer;
    const blob = new Blob([buffer], { type: 'image/gif' });
    downloadBlob(blob, buildExportFilename('gif'));
    return blob;
  } finally {
    options.signal?.removeEventListener('abort', abortHandler);
    worker.terminate();
  }
}
