import { GIFEncoder, applyPalette, type RgbTriplet } from 'gifenc';

type InitMsg = {
  type: 'init';
  width: number;
  height: number;
  delayMs: number;
  palette: RgbTriplet[];
};

type FrameMsg = {
  type: 'frame';
  rgbaBuffer: ArrayBuffer;
};

type FinishMsg = {
  type: 'finish';
};

type WorkerRequest = InitMsg | FrameMsg | FinishMsg;

let encoder: ReturnType<typeof GIFEncoder> | null = null;
let frameWidth = 0;
let frameHeight = 0;
let frameDelay = 67;
let fixedPalette: RgbTriplet[] = [];
let firstFrame = true;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'init') {
    encoder = GIFEncoder();
    frameWidth = msg.width;
    frameHeight = msg.height;
    frameDelay = msg.delayMs;
    fixedPalette = msg.palette;
    firstFrame = true;
    self.postMessage({ type: 'ready' });
    return;
  }

  if (msg.type === 'frame') {
    if (!encoder) return;
    const rgba = new Uint8ClampedArray(msg.rgbaBuffer);
    const indexed = applyPalette(rgba, fixedPalette);
    encoder.writeFrame(indexed, frameWidth, frameHeight, {
      palette: firstFrame ? fixedPalette : undefined,
      delay: frameDelay,
      repeat: 0,
    });
    firstFrame = false;
    self.postMessage({ type: 'frame-done' });
    return;
  }

  if (msg.type === 'finish') {
    if (!encoder) return;
    encoder.finish();
    const bytes = encoder.bytes();
    const copy = new Uint8Array(bytes);
    encoder.reset();
    encoder = null;
    (
      self as unknown as { postMessage: (msg: unknown, transfer?: Transferable[]) => void }
    ).postMessage({ type: 'done', buffer: copy.buffer }, [copy.buffer]);
  }
};
