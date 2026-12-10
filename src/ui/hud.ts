import type { SettingsStore } from '../app/settings';
import type { RampKey } from '../render/types';

export interface HudCallbacks {
  onFileSelected: (file: File) => void;
  onTogglePlay: () => boolean;
  onCopyText: () => Promise<void>;
  onSavePng: () => void;
  onToggleGlow: (glow: boolean) => void;
}

export interface HudElements {
  hud: HTMLElement;
  showHint: HTMLButtonElement;
  playBtn: HTMLButtonElement;
  setPlaying: (playing: boolean) => void;
}

export function setupHud(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  store: SettingsStore,
  callbacks: HudCallbacks,
): HudElements {
  const hud = root.querySelector<HTMLElement>('#hud')!;
  const showHint = root.querySelector<HTMLButtonElement>('#showHint')!;
  const uploadBtn = root.querySelector<HTMLButtonElement>('#uploadBtn')!;
  const fileInput = root.querySelector<HTMLInputElement>('#fileInput')!;
  const playBtn = root.querySelector<HTMLButtonElement>('#playBtn')!;
  const colsRange = root.querySelector<HTMLInputElement>('#colsRange')!;
  const contrastRange = root.querySelector<HTMLInputElement>('#contrastRange')!;
  const motionRange = root.querySelector<HTMLInputElement>('#motionRange')!;
  const rampSelect = root.querySelector<HTMLSelectElement>('#rampSelect')!;
  const glowBtn = root.querySelector<HTMLButtonElement>('#glowBtn')!;
  const invertBtn = root.querySelector<HTMLButtonElement>('#invertBtn')!;
  const copyBtn = root.querySelector<HTMLButtonElement>('#copyBtn')!;
  const saveBtn = root.querySelector<HTMLButtonElement>('#saveBtn')!;
  const hideBtn = root.querySelector<HTMLButtonElement>('#hideBtn')!;

  const syncFromSettings = (): void => {
    const s = store.get();
    colsRange.value = String(s.cols);
    contrastRange.value = String(s.contrast);
    motionRange.value = String(s.motion);
    rampSelect.value = s.ramp;
    glowBtn.classList.toggle('active', s.glow);
    glowBtn.setAttribute('aria-pressed', String(s.glow));
    invertBtn.classList.toggle('active', s.invert);
    invertBtn.setAttribute('aria-pressed', String(s.invert));
  };
  syncFromSettings();

  uploadBtn.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) {
      callbacks.onFileSelected(file);
      fileInput.value = '';
    }
  });

  colsRange.addEventListener('input', () => {
    store.update({ cols: parseInt(colsRange.value, 10) });
  });

  contrastRange.addEventListener('input', () => {
    store.update({ contrast: parseFloat(contrastRange.value) });
  });

  motionRange.addEventListener('input', () => {
    store.update({ motion: parseFloat(motionRange.value) });
  });

  rampSelect.addEventListener('change', () => {
    store.update({ ramp: rampSelect.value as RampKey });
  });

  const setPlaying = (playing: boolean): void => {
    playBtn.textContent = playing ? 'Pause' : 'Play';
    playBtn.setAttribute('aria-pressed', String(!playing));
  };

  playBtn.addEventListener('click', () => {
    const playing = callbacks.onTogglePlay();
    setPlaying(playing);
  });

  glowBtn.addEventListener('click', () => {
    const nextGlow = !store.get().glow;
    store.update({ glow: nextGlow });
    callbacks.onToggleGlow(nextGlow);
    syncFromSettings();
  });

  invertBtn.addEventListener('click', () => {
    store.update({ invert: !store.get().invert });
    syncFromSettings();
  });

  copyBtn.addEventListener('click', () => {
    void callbacks.onCopyText();
  });

  saveBtn.addEventListener('click', () => {
    callbacks.onSavePng();
  });

  let hudHidden = false;
  const toggleHud = (): void => {
    hudHidden = !hudHidden;
    hud.classList.toggle('hidden', hudHidden);
    showHint.classList.toggle('visible', hudHidden);
  };

  hideBtn.addEventListener('click', toggleHud);
  showHint.addEventListener('click', toggleHud);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      toggleHud();
      return;
    }

    // Fix #1: only intercept Space when focus is on body or canvas, never on buttons/sliders.
    if (e.key === ' ') {
      const active = document.activeElement;
      if (active === document.body || active === canvas || active === null) {
        e.preventDefault();
        const playing = callbacks.onTogglePlay();
        setPlaying(playing);
      }
    }
  });

  return { hud, showHint, playBtn, setPlaying };
}
