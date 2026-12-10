import './styles/main.css';
import { clampPan, getDefaultSettings, loadPersistedSettings, SettingsStore } from './app/settings';
import { autoTuneFromSource } from './image/autoTune';
import { ImageLoadError, loadDemoImage, loadImageFile } from './image/loadImage';
import { prepareSource } from './image/prepareSource';
import { exportOffscreenPng } from './export/png';
import { copyPlainText } from './export/text';
import { Canvas2DRenderer } from './render/canvas2d';
import type { PreparedSource, RenderParams } from './render/types';
import { setupDropzone } from './ui/dropzone';
import { ExportDialogController } from './ui/exportDialog';
import { setupHud } from './ui/hud';
import { renderMakeItYoursPreviews } from './ui/previews';
import { ToastManager } from './ui/toast';

export const DEMO_PHOTO = '/demo/photo.jpg';

const stageEl = document.querySelector<HTMLElement>('.stage');
const canvasEl = document.querySelector<HTMLCanvasElement>('#asciiCanvas');
const scanlinesEl = document.querySelector<HTMLElement>('#scanlines');
const dropOverlayEl = document.querySelector<HTMLElement>('#dropOverlay');

if (!stageEl || !canvasEl || !scanlinesEl || !dropOverlayEl) {
  throw new Error('Required stage elements are missing from index.html.');
}

const stage: HTMLElement = stageEl;
const canvas: HTMLCanvasElement = canvasEl;
const scanlines: HTMLElement = scanlinesEl;
const dropOverlay: HTMLElement = dropOverlayEl;

const renderer = new Canvas2DRenderer(canvas);
const params = new URLSearchParams(window.location.search);
const isDeterministicTest = params.get('paused') === '1';

const defaultSettings = getDefaultSettings(window.innerWidth);
const initialSettings = isDeterministicTest
  ? defaultSettings
  : loadPersistedSettings(defaultSettings);

const store = new SettingsStore(initialSettings, !isDeterministicTest);
const toast = new ToastManager();

const prefersReducedMotion =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let playing = !isDeterministicTest && !prefersReducedMotion;
let clock = 0;
let lastTs = 0;
let currentSource: PreparedSource | null = null;

let pointerX = 0;
let pointerY = 0;
let targetPointerX = 0;
let targetPointerY = 0;

let rippleX = 0.5;
let rippleY = 0.5;
let rippleAmp = 0;

function stageSize(): { w: number; h: number } {
  return {
    w: Math.max(1, stage.clientWidth || window.innerWidth),
    h: Math.max(1, stage.clientHeight || window.innerHeight),
  };
}

function currentRenderParams(): RenderParams {
  return {
    t: clock,
    settings: store.get(),
    pointer: { x: pointerX, y: pointerY },
    ripple: rippleAmp > 0.002 ? { x: rippleX, y: rippleY, amp: rippleAmp } : undefined,
  };
}

function handleResize(): void {
  const { w, h } = stageSize();
  renderer.resize(w, h, window.devicePixelRatio || 1);
  if (currentSource) {
    const s = store.get();
    const clamped = clampPan(
      s.panX,
      s.panY,
      s.fit,
      s.zoom,
      currentSource.width,
      currentSource.height,
      w,
      h,
    );
    if (clamped.panX !== s.panX || clamped.panY !== s.panY) {
      store.update(clamped);
    }
  }
}

async function handleFile(file: File): Promise<void> {
  try {
    const decoded = await loadImageFile(file);
    try {
      const prepared = prepareSource(decoded);
      currentSource = prepared;
      renderer.setSource(prepared);
      store.update({ panX: 0, panY: 0 });
      hud.dismissHero();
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

const exportDialog = new ExportDialogController({
  getSource: () => currentSource,
  getSettings: () => store.get(),
  getClock: () => clock,
  getStageSize: stageSize,
  getRenderer: () => renderer,
  onLoopSecondsChange: (loopSeconds) => {
    store.update({ loop: true, loopSeconds });
  },
  onToast: (msg, kind) => toast.show(msg, kind),
});

const hud = setupHud(stage, canvas, store, {
  onFileSelected: (file) => {
    void handleFile(file);
  },
  onTogglePlay: () => {
    playing = !playing;
    return playing;
  },
  onAutoTune: () => {
    if (!currentSource) return;
    const tuned = autoTuneFromSource(currentSource);
    store.update(tuned);
    toast.show(`Auto-tuned: ${tuned.theme} theme, contrast ${tuned.contrast.toFixed(2)}`);
  },
  onResetFrame: () => {
    store.update({ zoom: 1, panX: 0, panY: 0, fit: 'cover' });
  },
  onToggleGlow: (glow) => {
    scanlines.style.opacity = glow ? '0.45' : '0.15';
  },
  onCopyText: async () => {
    try {
      await copyPlainText(renderer, currentRenderParams());
      toast.show('Copied ASCII frame to clipboard.');
    } catch {
      toast.show('Could not access clipboard.', 'error');
    }
  },
  onSavePng: () => {
    if (!currentSource) return;
    const { w, h } = stageSize();
    void exportOffscreenPng(currentSource, store.get(), w, h, clock, 1)
      .then((dims) => toast.show(`Saved ${dims.width}×${dims.height} PNG.`))
      .catch(() => toast.show('Could not save PNG.', 'error'));
  },
  onOpenExport: () => {
    exportDialog.open();
  },
});

hud.setPlaying(playing);
setupDropzone(dropOverlay, (file) => {
  void handleFile(file);
});

// Keep pan clamped when zoom or fit changes from HUD controls
store.subscribe((s) => {
  if (!currentSource) return;
  const { w, h } = stageSize();
  const clamped = clampPan(
    s.panX,
    s.panY,
    s.fit,
    s.zoom,
    currentSource.width,
    currentSource.height,
    w,
    h,
  );
  if (Math.abs(clamped.panX - s.panX) > 1e-5 || Math.abs(clamped.panY - s.panY) > 1e-5) {
    store.update(clamped);
  }
});

// Pointer capture for pan, tap-to-ripple, parallax, and pinch-to-zoom
const activePointers = new Map<number, { x: number; y: number }>();
let dragPointerId: number | null = null;
let dragStartX = 0;
let dragStartY = 0;
let dragLastX = 0;
let dragLastY = 0;
let dragMoved = false;
let pinchStartDist = 0;
let pinchStartZoom = 1;

function pointerDistance(): number {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  const [a, b] = pts;
  if (!a || !b) return 0;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

canvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // Ignore if synthetic event lacks pointer capture support
  }

  if (activePointers.size === 1) {
    dragPointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragMoved = false;
  } else if (activePointers.size === 2) {
    pinchStartDist = pointerDistance();
    pinchStartZoom = store.get().zoom;
    dragPointerId = null;
  }
});

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);

  if (e.pointerType === 'mouse' && activePointers.size === 0) {
    targetPointerX = ((e.clientX - rect.left) / w - 0.5) * 2;
    targetPointerY = ((e.clientY - rect.top) / h - 0.5) * 2;
  }

  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2 && pinchStartDist > 0) {
    const dist = pointerDistance();
    const nextZoom = Math.min(
      3,
      Math.max(1, Math.round(pinchStartZoom * (dist / pinchStartDist) * 20) / 20),
    );
    store.update({ zoom: nextZoom });
    dragMoved = true;
    return;
  }

  if (dragPointerId === e.pointerId && currentSource) {
    const totalMove = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
    if (totalMove > 6) {
      dragMoved = true;
    }

    const s = store.get();
    if (dragMoved && (s.zoom > 1 || s.fit === 'contain')) {
      const dx = (e.clientX - dragLastX) / w;
      const dy = (e.clientY - dragLastY) / h;
      const next = clampPan(
        s.panX - dx / s.zoom,
        s.panY - dy / s.zoom,
        s.fit,
        s.zoom,
        currentSource.width,
        currentSource.height,
        w,
        h,
      );
      store.update(next);
    }
    dragLastX = e.clientX;
    dragLastY = e.clientY;
  }
});

function handlePointerEnd(e: PointerEvent): void {
  const wasSingleDrag = dragPointerId === e.pointerId && !dragMoved;
  activePointers.delete(e.pointerId);
  if (dragPointerId === e.pointerId) {
    dragPointerId = null;
  }
  if (activePointers.size < 2) {
    pinchStartDist = 0;
  }

  if (wasSingleDrag) {
    const rect = canvas.getBoundingClientRect();
    rippleX = (e.clientX - rect.left) / Math.max(1, rect.width);
    rippleY = (e.clientY - rect.top) / Math.max(1, rect.height);
    rippleAmp = 1.0;
  }
}

canvas.addEventListener('pointerup', handlePointerEnd);
canvas.addEventListener('pointercancel', handlePointerEnd);
canvas.addEventListener('pointerleave', () => {
  targetPointerX = 0;
  targetPointerY = 0;
});

window.addEventListener('resize', handleResize);
handleResize();

void loadDemoImage(DEMO_PHOTO)
  .then((decoded) => {
    try {
      const prepared = prepareSource(decoded);
      currentSource = prepared;
      renderer.setSource(prepared);
      renderMakeItYoursPreviews(document.body, prepared, {
        onSelectTheme: (theme) => {
          hud.dismissHero();
          store.update({ theme });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        onSelectRamp: (ramp) => {
          hud.dismissHero();
          store.update({ ramp });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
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
    const s = store.get();
    if (s.loop) {
      clock = (clock + dt) % s.loopSeconds;
    } else {
      clock += dt * s.motion;
    }
    rippleAmp *= Math.pow(0.18, dt);
  }

  pointerX += (targetPointerX - pointerX) * 0.08;
  pointerY += (targetPointerY - pointerY) * 0.08;

  renderer.render(currentRenderParams());
}

requestAnimationFrame(tick);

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
