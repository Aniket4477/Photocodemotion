import type { Settings } from '../render/types';

export type PresetKey = 'portrait' | 'high-contrast' | 'soft' | 'retro' | 'detailed';

export interface PresetDefinition {
  readonly key: PresetKey;
  readonly label: string;
  readonly patch: Partial<Settings>;
}

export const PRESETS: readonly PresetDefinition[] = [
  {
    key: 'portrait',
    label: 'Portrait',
    patch: {
      cols: 132,
      contrast: 1.15,
      ramp: 'classic',
      theme: 'slate',
      glow: true,
      invert: false,
    },
  },
  {
    key: 'high-contrast',
    label: 'High contrast',
    patch: {
      cols: 140,
      contrast: 1.75,
      ramp: 'classic',
      theme: 'mono',
      glow: true,
      invert: false,
    },
  },
  {
    key: 'soft',
    label: 'Soft',
    patch: {
      cols: 120,
      contrast: 0.9,
      ramp: 'smooth',
      theme: 'slate',
      glow: false,
      invert: false,
    },
  },
  {
    key: 'retro',
    label: 'Retro terminal',
    patch: {
      cols: 112,
      contrast: 1.35,
      ramp: 'classic',
      theme: 'phosphor',
      glow: true,
      invert: false,
    },
  },
  {
    key: 'detailed',
    label: 'Detailed',
    patch: {
      cols: 176,
      contrast: 1.2,
      ramp: 'detailed',
      theme: 'slate',
      glow: true,
      invert: false,
    },
  },
];
