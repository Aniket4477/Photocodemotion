import type { Settings } from '../render/types';

export function getDefaultSettings(viewportWidth = 1280): Settings {
  return {
    cols: viewportWidth <= 600 ? 90 : 132,
    contrast: 1.15,
    motion: 1.15,
    ramp: 'classic',
    theme: 'slate',
    glow: true,
    invert: false,
    fit: 'cover',
    zoom: 1,
    panX: 0,
    panY: 0,
    loop: false,
    loopSeconds: 8,
  };
}

export class SettingsStore {
  private state: Settings;
  private listeners = new Set<(s: Settings) => void>();

  constructor(initial: Settings) {
    this.state = { ...initial };
  }

  get(): Settings {
    return this.state;
  }

  update(patch: Partial<Settings>): void {
    this.state = { ...this.state, ...patch };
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
