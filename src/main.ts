import './styles/main.css';
import { SettingsStore, getDefaultSettings } from './app/settings';
import { ImageLoadError, loadDemoImage, loadImageFile } from './image/loadImage';
import { prepareSource } from './image/prepareSource';
import { Canvas2DRenderer } from './render/canvas2d';
import type { RenderParams } from './render/types';
import { setupDropzone } from './ui/dropzone';
import { setupHud } from './ui/hud';
import { ToastManager } from './ui/toast';

export const DEMO_PHOTO = '/demo/photo.jpg';

const canvas = document.querySelector<HTMLCanvasElement>('#asciiCanvas');
const scanlines = document.querySelector<HTMLElement>('#scanlines');
const dropOverlay = document.querySelector<HTMLElement>('#dropOverlay');

if (!canvas || !scanlines || !dropOverlay) {
  throw new Error('Required stage elements are missing from index.html.');
}

const renderer = new Canvas2DRenderer(canvas);
const store = new SettingsStore(getDefaultSettings(window.innerWidth));
const toast = new ToastManager();

const params = new URLSearchParams(window.location.search);
let playing = params.get('paused') !== '1';
let clock = 0;
let lastTs = 0;

let pointerX = 0;
let pointerY = 0;
let targetPointerX = 0;
let targetPointerY = 0;

let rippleX = 0.5;
let rippleY = 0.5;
let rippleAmp = 0;

function currentRenderParams(): RenderParams {
  return {
    t: clock,
    settings: store.get(),
    pointer: { x: pointerX, y: pointerY },
    ripple: rippleAmp > 0.002 ? { x: rippleX, y: rippleY, amp: rippleAmp } : undefined,
  };
}

function handleResize(): void {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}

async function handleFile(file: File): Promise<void> {
  try {
    const decoded = await loadImageFile(file);
    try {
      const prepared = prepareSource(decoded);
      renderer.setSource(prepared);
    } finally {
      if ('close' in decoded) decoded.close();
    }
  } catch (err) {
    const msg =
      err instanceof ImageLoadError
        ? err.message
        : 'Could not load that image. Please try another JPEG, PNG, or WebP file.';
    toast.show(msg, 'error');
  }
}

const hud = setupHud(document.body, canvas, store, {
  onFileSelected: (file) => {
    void handleFile(file);
  },
  onTogglePlay: () => {
    playing = !playing;
    return playing;
  },
  onToggleGlow: (glow) => {
    scanlines.style.opacity = glow ? '0.45' : '0.15';
  },
  onCopyText: async () => {
    const text = renderer.toText(currentRenderParams());
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.show('Copied ASCII frame to clipboard.');
    } catch {
      toast.show('Could not access clipboard.', 'error');
    }
  },
  onSavePng: () => {
    const link = document.createElement('a');
    link.download = 'ascii-portrait.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  },
});

hud.setPlaying(playing);
setupDropzone(dropOverlay, (file) => {
  void handleFile(file);
});

canvas.addEventListener('pointermove', (e) => {
  targetPointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
  targetPointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
});

canvas.addEventListener('pointerleave', () => {
  targetPointerX = 0;
  targetPointerY = 0;
});

canvas.addEventListener('pointerdown', (e) => {
  rippleX = e.clientX / Math.max(1, window.innerWidth);
  rippleY = e.clientY / Math.max(1, window.innerHeight);
  rippleAmp = 1.0;
});

window.addEventListener('resize', handleResize);
handleResize();

void loadDemoImage(DEMO_PHOTO)
  .then((decoded) => {
    try {
      renderer.setSource(prepareSource(decoded));
    } finally {
      if ('close' in decoded) decoded.close();
    }
    renderer.render(currentRenderParams());
  })
  .catch(() => {
    toast.show('Could not load the demo photo.', 'error');
  });

function tick(ts: number): void {
  requestAnimationFrame(tick);

  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  if (playing) {
    clock += dt * store.get().motion;
    rippleAmp *= Math.pow(0.18, dt);
  }

  pointerX += (targetPointerX - pointerX) * 0.08;
  pointerY += (targetPointerY - pointerY) * 0.08;

  renderer.render(currentRenderParams());
}

requestAnimationFrame(tick);

// Test inspection helper for deterministic t=0 golden & screenshot verification.
declare global {
  interface Window {
    __livingAscii?: {
      toTextAt: (t: number) => string;
      renderAt: (t: number) => void;
    };
  }
}

window.__livingAscii = {
  toTextAt: (t: number) =>
    renderer.toText({
      t,
      settings: store.get(),
      pointer: { x: 0, y: 0 },
    }),
  renderAt: (t: number) => {
    playing = false;
    clock = t;
    pointerX = 0;
    pointerY = 0;
    rippleAmp = 0;
    hud.setPlaying(false);
    renderer.render({
      t,
      settings: store.get(),
      pointer: { x: 0, y: 0 },
    });
  },
};
