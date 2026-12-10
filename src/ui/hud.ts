import { PRESETS, type PresetKey } from '../app/presets';
import type { SettingsStore } from '../app/settings';
import type { FitMode, LoopSeconds, RampKey, ThemeKey } from '../render/types';

export interface HudCallbacks {
  onFileSelected: (file: File) => void;
  onTogglePlay: () => boolean;
  onAutoTune: () => void;
  onResetFrame: () => void;
  onCopyText: () => Promise<void>;
  onSavePng: () => void;
  onOpenExport: () => void;
  onToggleGlow: (glow: boolean) => void;
}

export interface HudElements {
  hud: HTMLElement;
  showHint: HTMLButtonElement;
  playBtn: HTMLButtonElement;
  setPlaying: (playing: boolean) => void;
  dismissHero: () => void;
}

export function setupHud(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  store: SettingsStore,
  callbacks: HudCallbacks,
): HudElements {
  const hud = stage.querySelector<HTMLElement>('#hud')!;
  const heroCta = stage.querySelector<HTMLElement>('#heroCta')!;
  const heroUploadBtn = stage.querySelector<HTMLButtonElement>('#heroUploadBtn')!;
  const showHint = stage.querySelector<HTMLButtonElement>('#showHint')!;
  const uploadBtn = stage.querySelector<HTMLButtonElement>('#uploadBtn')!;
  const fileInput = stage.querySelector<HTMLInputElement>('#fileInput')!;
  const playBtn = stage.querySelector<HTMLButtonElement>('#playBtn')!;
  const autoBtn = stage.querySelector<HTMLButtonElement>('#autoBtn')!;
  const presetSelect = stage.querySelector<HTMLSelectElement>('#presetSelect')!;
  const themeSelect = stage.querySelector<HTMLSelectElement>('#themeSelect')!;
  const rampSelect = stage.querySelector<HTMLSelectElement>('#rampSelect')!;
  const colsRange = stage.querySelector<HTMLInputElement>('#colsRange')!;
  const contrastRange = stage.querySelector<HTMLInputElement>('#contrastRange')!;
  const motionRange = stage.querySelector<HTMLInputElement>('#motionRange')!;
  const loopBtn = stage.querySelector<HTMLButtonElement>('#loopBtn')!;
  const loopSecondsSelect = stage.querySelector<HTMLSelectElement>('#loopSecondsSelect')!;
  const glowBtn = stage.querySelector<HTMLButtonElement>('#glowBtn')!;
  const invertBtn = stage.querySelector<HTMLButtonElement>('#invertBtn')!;
  const fitSelect = stage.querySelector<HTMLSelectElement>('#fitSelect')!;
  const zoomRange = stage.querySelector<HTMLInputElement>('#zoomRange')!;
  const resetFrameBtn = stage.querySelector<HTMLButtonElement>('#resetFrameBtn')!;
  const copyBtn = stage.querySelector<HTMLButtonElement>('#copyBtn')!;
  const saveBtn = stage.querySelector<HTMLButtonElement>('#saveBtn')!;
  const openExportBtn = stage.querySelector<HTMLButtonElement>('#openExportBtn')!;
  const hideBtn = stage.querySelector<HTMLButtonElement>('#hideBtn')!;
  const sheetToggleBtn = stage.querySelector<HTMLButtonElement>('#sheetToggleBtn')!;
  const sheetToggleLabel = stage.querySelector<HTMLElement>('#sheetToggleLabel')!;
  const tabBtns = Array.from(stage.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  const panels = Array.from(stage.querySelectorAll<HTMLElement>('.hud-group'));

  const dismissHero = (): void => {
    heroCta.classList.add('dismissed');
  };

  const syncFromSettings = (): void => {
    const s = store.get();
    colsRange.value = String(s.cols);
    contrastRange.value = String(s.contrast);
    motionRange.value = String(s.motion);
    loopBtn.classList.toggle('active', s.loop);
    loopBtn.textContent = s.loop ? 'Loop' : 'Classic';
    loopBtn.setAttribute('aria-pressed', String(s.loop));
    loopSecondsSelect.value = String(s.loopSeconds);
    loopSecondsSelect.disabled = !s.loop;
    rampSelect.value = s.ramp;
    themeSelect.value = s.theme;
    fitSelect.value = s.fit;
    zoomRange.value = String(s.zoom);
    glowBtn.classList.toggle('active', s.glow);
    glowBtn.setAttribute('aria-pressed', String(s.glow));
    invertBtn.classList.toggle('active', s.invert);
    invertBtn.setAttribute('aria-pressed', String(s.invert));
    canvas.classList.toggle('can-pan', s.zoom > 1 || s.fit === 'contain');
    callbacks.onToggleGlow(s.glow);
  };

  syncFromSettings();
  store.subscribe(syncFromSettings);

  uploadBtn.addEventListener('click', () => {
    fileInput.click();
  });
  heroUploadBtn.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) {
      dismissHero();
      callbacks.onFileSelected(file);
      fileInput.value = '';
    }
  });

  presetSelect.addEventListener('change', () => {
    const key = presetSelect.value as PresetKey;
    const preset = PRESETS.find((p) => p.key === key);
    if (preset) {
      dismissHero();
      store.update(preset.patch);
    }
  });

  themeSelect.addEventListener('change', () => {
    dismissHero();
    store.update({ theme: themeSelect.value as ThemeKey });
  });

  rampSelect.addEventListener('change', () => {
    dismissHero();
    store.update({ ramp: rampSelect.value as RampKey });
  });

  colsRange.addEventListener('input', () => {
    dismissHero();
    store.update({ cols: parseInt(colsRange.value, 10) });
  });

  contrastRange.addEventListener('input', () => {
    dismissHero();
    store.update({ contrast: parseFloat(contrastRange.value) });
  });

  motionRange.addEventListener('input', () => {
    dismissHero();
    store.update({ motion: parseFloat(motionRange.value) });
  });

  loopBtn.addEventListener('click', () => {
    dismissHero();
    const nextLoop = !store.get().loop;
    store.update({
      loop: nextLoop,
      motion: nextLoop ? 1.0 : 1.15,
    });
  });

  loopSecondsSelect.addEventListener('change', () => {
    dismissHero();
    store.update({ loopSeconds: Number(loopSecondsSelect.value) as LoopSeconds });
  });

  fitSelect.addEventListener('change', () => {
    dismissHero();
    store.update({ fit: fitSelect.value as FitMode, panX: 0, panY: 0 });
  });

  zoomRange.addEventListener('input', () => {
    dismissHero();
    store.update({ zoom: parseFloat(zoomRange.value) });
  });

  resetFrameBtn.addEventListener('click', () => {
    callbacks.onResetFrame();
  });

  autoBtn.addEventListener('click', () => {
    dismissHero();
    callbacks.onAutoTune();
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
    dismissHero();
    store.update({ glow: !store.get().glow });
  });

  invertBtn.addEventListener('click', () => {
    dismissHero();
    store.update({ invert: !store.get().invert });
  });

  copyBtn.addEventListener('click', () => {
    void callbacks.onCopyText();
  });

  saveBtn.addEventListener('click', () => {
    callbacks.onSavePng();
  });

  openExportBtn.addEventListener('click', () => {
    callbacks.onOpenExport();
  });

  // Mobile sheet expand/collapse & tabs
  sheetToggleBtn.addEventListener('click', () => {
    const collapsed = hud.classList.toggle('collapsed');
    sheetToggleBtn.setAttribute('aria-expanded', String(!collapsed));
    sheetToggleLabel.textContent = collapsed ? 'Controls' : 'Close';
  });

  for (const btn of tabBtns) {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      if (!targetTab) return;
      for (const b of tabBtns) {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      }
      for (const p of panels) {
        p.classList.toggle('active', p.dataset.panel === targetTab);
      }
      if (hud.classList.contains('collapsed')) {
        hud.classList.remove('collapsed');
        sheetToggleBtn.setAttribute('aria-expanded', 'true');
        sheetToggleLabel.textContent = 'Close';
      }
    });
  }

  let uiHidden = false;
  const toggleUi = (): void => {
    uiHidden = !uiHidden;
    stage.classList.toggle('ui-hidden', uiHidden);
  };

  hideBtn.addEventListener('click', toggleUi);
  showHint.addEventListener('click', toggleUi);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      toggleUi();
      return;
    }

    // Only intercept Space when focus is on body or canvas, never on buttons/sliders.
    if (e.key === ' ') {
      const active = document.activeElement;
      if (active === document.body || active?.id === 'asciiCanvas' || active === null) {
        e.preventDefault();
        const playing = callbacks.onTogglePlay();
        setPlaying(playing);
      }
    }
  });

  return { hud, showHint, playBtn, setPlaying, dismissHero };
}
