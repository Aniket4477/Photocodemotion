import { computeAspectScale } from '../render/motion';
import { RAMPS } from '../render/ramps';
import { THEMES } from '../render/themes';
import type { FitMode, LoopSeconds, RampKey, Settings, ThemeKey } from '../render/types';

export const SETTINGS_STORAGE_KEY = 'living-ascii-settings-v2';

export function getDefaultSettings(viewportWidth = 1280, viewportHeight = 720): Settings {
  const isPortraitViewport = viewportWidth < viewportHeight;
  return {
    cols: viewportWidth <= 600 ? 90 : 132,
    contrast: 1.15,
    motion: 1.0,
    ramp: 'classic',
    theme: 'slate',
    glow: true,
    invert: false,
    fit: isPortraitViewport ? 'contain' : 'cover',
    zoom: 1,
    panX: 0,
    panY: 0,
    loop: true,
    loopSeconds: 8,
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function sanitizeSettings(raw: unknown, fallback: Settings): Settings {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;

  const cols =
    typeof r.cols === 'number' && Number.isFinite(r.cols)
      ? clamp(Math.round(r.cols), 70, 190)
      : fallback.cols;
  const contrast =
    typeof r.contrast === 'number' && Number.isFinite(r.contrast)
      ? clamp(Math.round(r.contrast * 20) / 20, 0.6, 2.2)
      : fallback.contrast;
  const motion =
    typeof r.motion === 'number' && Number.isFinite(r.motion)
      ? clamp(Math.round(r.motion * 20) / 20, 0, 2.5)
      : fallback.motion;
  const ramp: RampKey =
    typeof r.ramp === 'string' && r.ramp in RAMPS ? (r.ramp as RampKey) : fallback.ramp;
  const theme: ThemeKey =
    typeof r.theme === 'string' && r.theme in THEMES ? (r.theme as ThemeKey) : fallback.theme;
  const glow = typeof r.glow === 'boolean' ? r.glow : fallback.glow;
  const invert = typeof r.invert === 'boolean' ? r.invert : fallback.invert;
  const fit: FitMode = r.fit === 'cover' || r.fit === 'contain' ? r.fit : fallback.fit;
  const zoom =
    typeof r.zoom === 'number' && Number.isFinite(r.zoom) ? clamp(r.zoom, 1, 3) : fallback.zoom;
  const panX =
    typeof r.panX === 'number' && Number.isFinite(r.panX) ? clamp(r.panX, -1, 1) : fallback.panX;
  const panY =
    typeof r.panY === 'number' && Number.isFinite(r.panY) ? clamp(r.panY, -1, 1) : fallback.panY;
  const loop = typeof r.loop === 'boolean' ? r.loop : fallback.loop;
  const loopSeconds: LoopSeconds =
    r.loopSeconds === 4 || r.loopSeconds === 6 || r.loopSeconds === 8 || r.loopSeconds === 12
      ? r.loopSeconds
      : fallback.loopSeconds;

  return {
    cols,
    contrast,
    motion,
    ramp,
    theme,
    glow,
    invert,
    fit,
    zoom,
    panX,
    panY,
    loop,
    loopSeconds,
  };
}

export function loadPersistedSettings(fallback: Settings): Settings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    return sanitizeSettings(JSON.parse(raw), fallback);
  } catch {
    return fallback;
  }
}

export function savePersistedSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota or private-browsing storage errors.
  }
}

export function clampPan(
  panX: number,
  panY: number,
  fit: FitMode,
  zoom: number,
  srcWidth: number,
  srcHeight: number,
  viewW: number,
  viewH: number,
): { panX: number; panY: number } {
  if (fit === 'contain') {
    return { panX: clamp(panX, -0.5, 0.5), panY: clamp(panY, -0.5, 0.5) };
  }
  const { mapScaleX, mapScaleY } = computeAspectScale(srcWidth, srcHeight, viewW, viewH, 'cover');
  const maxPanX = Math.max(0, 0.5 - (0.5 * mapScaleX) / Math.max(1, zoom));
  const maxPanY = Math.max(0, 0.5 - (0.5 * mapScaleY) / Math.max(1, zoom));
  return {
    panX: clamp(panX, -maxPanX, maxPanX),
    panY: clamp(panY, -maxPanY, maxPanY),
  };
}

export class SettingsStore {
  private state: Settings;
  private listeners = new Set<(s: Settings) => void>();

  constructor(
    initial: Settings,
    private readonly persist = true,
  ) {
    this.state = { ...initial };
  }

  get(): Settings {
    return this.state;
  }

  update(patch: Partial<Settings>): void {
    this.state = { ...this.state, ...patch };
    if (this.persist) {
      savePersistedSettings(this.state);
    }
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  subscribe(listener: (s: Settings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
