import { Canvas2DRenderer } from '../render/canvas2d';
import type { PreparedSource, Settings } from '../render/types';
import { buildExportFilename, downloadBlob } from './filename';
import { stepDeterministicFrames } from './frameStepper';

export type VideoAspect = 'original' | '1:1' | '4:5' | '9:16' | '16:9';

export interface VideoExportOptions {
  readonly source: PreparedSource;
  readonly settings: Settings;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly aspect: VideoAspect;
  readonly loopSeconds: 4 | 6 | 8 | 12;
  readonly signal?: AbortSignal;
  readonly onProgress?: (fraction: number) => void;
  readonly onMode?: (mode: 'webcodecs' | 'mediarecorder', formatLabel: string) => void;
}

export function computeVideoDimensions(
  aspect: VideoAspect,
  stageWidth: number,
  stageHeight: number,
): { width: number; height: number } {
  switch (aspect) {
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '16:9':
      return { width: 1280, height: 720 };
    case 'original': {
      const maxDim = 1080;
      const scale = Math.min(1, maxDim / Math.max(stageWidth, stageHeight));
      const even = (n: number): number => Math.max(64, Math.floor((n * scale) / 2) * 2);
      return {
        width: even(stageWidth),
        height: even(stageHeight),
      };
    }
  }
}

interface SelectedWebCodecsTarget {
  container: 'mp4' | 'webm';
  codecString: string;
  muxerCodec: 'avc' | 'V_VP9' | 'V_VP8';
  mimeType: string;
  ext: 'mp4' | 'webm';
}

async function detectWebCodecsTarget(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<SelectedWebCodecsTarget | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const candidates: SelectedWebCodecsTarget[] = [
    {
      container: 'mp4',
      codecString: 'avc1.4d002a',
      muxerCodec: 'avc',
      mimeType: 'video/mp4',
      ext: 'mp4',
    },
    {
      container: 'mp4',
      codecString: 'avc1.42001f',
      muxerCodec: 'avc',
      mimeType: 'video/mp4',
      ext: 'mp4',
    },
    {
      container: 'mp4',
      codecString: 'avc1.64002a',
      muxerCodec: 'avc',
      mimeType: 'video/mp4',
      ext: 'mp4',
    },
    {
      container: 'webm',
      codecString: 'vp09.00.10.08',
      muxerCodec: 'V_VP9',
      mimeType: 'video/webm',
      ext: 'webm',
    },
    {
      container: 'webm',
      codecString: 'vp8',
      muxerCodec: 'V_VP8',
      mimeType: 'video/webm',
      ext: 'webm',
    },
  ];

  for (const candidate of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: candidate.codecString,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) {
        return candidate;
      }
    } catch {
      // Try next codec candidate
    }
  }
  return null;
}

async function exportWithWebCodecs(
  options: VideoExportOptions,
  target: SelectedWebCodecsTarget,
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<void> {
  options.onMode?.('webcodecs', target.ext.toUpperCase());

  const frameDurationUs = Math.round(1_000_000 / fps);
  let encoderError: Error | null = null;
  let encoder: VideoEncoder | null = null;

  if (target.container === 'mp4') {
    const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: {
        codec: 'avc',
        width,
        height,
        frameRate: fps,
      },
      fastStart: 'in-memory',
    });

    encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    try {
      encoder.configure({
        codec: target.codecString,
        width,
        height,
        bitrate,
        framerate: fps,
      });

      await stepDeterministicFrames({
        source: options.source,
        settings: options.settings,
        width,
        height,
        fps,
        loopSeconds: options.loopSeconds,
        signal: options.signal,
        onFrame: async (canvas, index, total, timestampUs) => {
          if (encoderError) throw encoderError;
          while (encoder && encoder.encodeQueueSize > 8) {
            if (options.signal?.aborted) {
              throw new DOMException('Export cancelled', 'AbortError');
            }
            await new Promise((r) => window.setTimeout(r, 8));
          }
          const frame = new VideoFrame(canvas, {
            timestamp: timestampUs,
            duration: frameDurationUs,
          });
          try {
            encoder?.encode(frame, { keyFrame: index % fps === 0 });
          } finally {
            frame.close();
          }
          options.onProgress?.((index + 1) / total);
        },
      });

      await encoder.flush();
      if (encoderError) throw encoderError;
      muxer.finalize();
      const blob = new Blob([muxer.target.buffer], { type: target.mimeType });
      downloadBlob(blob, buildExportFilename(target.ext));
    } finally {
      try {
        if (encoder.state !== 'closed') encoder.close();
      } catch {
        // Ignore close errors during cleanup
      }
      encoder = null;
    }
    return;
  }

  // WebM muxer path (VP9 / VP8)
  const { Muxer, ArrayBufferTarget } = await import('webm-muxer');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: target.muxerCodec,
      width,
      height,
      frameRate: fps,
    },
  });

  encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    encoder.configure({
      codec: target.codecString,
      width,
      height,
      bitrate,
      framerate: fps,
    });

    await stepDeterministicFrames({
      source: options.source,
      settings: options.settings,
      width,
      height,
      fps,
      loopSeconds: options.loopSeconds,
      signal: options.signal,
      onFrame: async (canvas, index, total, timestampUs) => {
        if (encoderError) throw encoderError;
        while (encoder && encoder.encodeQueueSize > 8) {
          if (options.signal?.aborted) {
            throw new DOMException('Export cancelled', 'AbortError');
          }
          await new Promise((r) => window.setTimeout(r, 8));
        }
        const frame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });
        try {
          encoder?.encode(frame, { keyFrame: index % fps === 0 });
        } finally {
          frame.close();
        }
        options.onProgress?.((index + 1) / total);
      },
    });

    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: target.mimeType });
    downloadBlob(blob, buildExportFilename(target.ext));
  } finally {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // Ignore close errors during cleanup
    }
    encoder = null;
  }
}

function pickMediaRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return null;
}

async function exportWithMediaRecorder(
  options: VideoExportOptions,
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<void> {
  const picked = pickMediaRecorderMime();
  if (!picked) {
    throw new Error('Video export is not supported in this browser.');
  }

  options.onMode?.('mediarecorder', picked.ext.toUpperCase());

  const offscreen = document.createElement('canvas');
  const renderer = new Canvas2DRenderer(offscreen);
  renderer.setSource(options.source);
  renderer.resize(width, height, 1);

  const stream = offscreen.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: picked.mimeType,
    videoBitsPerSecond: bitrate,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
  });

  let rafId = 0;
  const start = performance.now();
  const durationMs = options.loopSeconds * 1000;

  const cleanup = (): void => {
    window.cancelAnimationFrame(rafId);
    for (const track of stream.getTracks()) {
      track.stop();
    }
    offscreen.width = 0;
    offscreen.height = 0;
  };

  const onAbort = (): void => {
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      // Ignore stop error on abort
    }
  };
  options.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    recorder.start(250);

    await new Promise<void>((resolve, reject) => {
      const drawNext = (now: number): void => {
        if (options.signal?.aborted) {
          reject(new DOMException('Export cancelled', 'AbortError'));
          return;
        }
        const elapsed = now - start;
        const fraction = Math.min(1, elapsed / durationMs);
        const t = fraction * options.loopSeconds;

        renderer.render({
          t,
          settings: { ...options.settings, loop: true, loopSeconds: options.loopSeconds },
          pointer: { x: 0, y: 0 },
        });
        options.onProgress?.(fraction);

        if (elapsed >= durationMs) {
          resolve();
          return;
        }
        rafId = window.requestAnimationFrame(drawNext);
      };

      rafId = window.requestAnimationFrame(drawNext);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;

    if (options.signal?.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    const blob = new Blob(chunks, { type: picked.mimeType });
    downloadBlob(blob, buildExportFilename(picked.ext));
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
    chunks.length = 0;
    cleanup();
  }
}

export async function exportLoopingVideo(options: VideoExportOptions): Promise<void> {
  const fps = 30;
  const { width, height } = computeVideoDimensions(
    options.aspect,
    options.stageWidth,
    options.stageHeight,
  );
  const bitrate = Math.max(
    2_500_000,
    Math.min(12_000_000, Math.round(8_000_000 * ((width * height) / (1080 * 1080)))),
  );

  const webCodecsTarget = await detectWebCodecsTarget(width, height, fps, bitrate);
  if (webCodecsTarget) {
    await exportWithWebCodecs(options, webCodecsTarget, width, height, fps, bitrate);
  } else {
    await exportWithMediaRecorder(options, width, height, fps, bitrate);
  }
}
