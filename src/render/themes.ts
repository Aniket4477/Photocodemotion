import type { ThemeKey } from './types';

export const BRIGHT_SHADES = 24;

export interface ThemePalette {
  readonly key: ThemeKey;
  readonly label: string;
  readonly background: string;
  readonly glowColor: string;
  readonly colors: readonly string[];
  readonly isLight: boolean;
}

function buildLut(fn: (t: number) => readonly [number, number, number]): readonly string[] {
  return Array.from({ length: BRIGHT_SHADES }, (_, i) => {
    const t = i / (BRIGHT_SHADES - 1);
    const [r, g, b] = fn(t);
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  });
}

export const THEMES: Record<ThemeKey, ThemePalette> = {
  slate: {
    key: 'slate',
    label: 'Slate',
    background: '#04050e',
    glowColor: 'rgba(220, 232, 255, 0.42)',
    isLight: false,
    colors: buildLut((t) => [
      92 + 163 * Math.pow(t, 0.85),
      102 + 153 * Math.pow(t, 0.85),
      126 + 129 * Math.pow(t, 0.8),
    ]),
  },
  phosphor: {
    key: 'phosphor',
    label: 'Phosphor',
    background: '#030c06',
    glowColor: 'rgba(110, 255, 150, 0.42)',
    isLight: false,
    colors: buildLut((t) => [
      38 + 135 * Math.pow(t, 1.05),
      118 + 137 * Math.pow(t, 0.78),
      64 + 130 * Math.pow(t, 0.95),
    ]),
  },
  amber: {
    key: 'amber',
    label: 'Amber',
    background: '#0c0702',
    glowColor: 'rgba(255, 190, 90, 0.42)',
    isLight: false,
    colors: buildLut((t) => [
      128 + 127 * Math.pow(t, 0.75),
      78 + 142 * Math.pow(t, 0.88),
      26 + 118 * Math.pow(t, 1.15),
    ]),
  },
  mono: {
    key: 'mono',
    label: 'Mono',
    background: '#000000',
    glowColor: 'rgba(255, 255, 255, 0.36)',
    isLight: false,
    colors: buildLut((t) => {
      const v = 96 + 159 * Math.pow(t, 0.85);
      return [v, v, v];
    }),
  },
  paper: {
    key: 'paper',
    label: 'Paper',
    background: '#f4f1ea',
    glowColor: 'rgba(20, 22, 30, 0.16)',
    isLight: true,
    colors: buildLut((t) => [
      165 - 147 * Math.pow(t, 0.85),
      160 - 142 * Math.pow(t, 0.85),
      150 - 128 * Math.pow(t, 0.85),
    ]),
  },
};

export function mapToShadeIndex(shaped: number): number {
  const clamped = Math.min(1, Math.max(0, shaped));
  return Math.min(BRIGHT_SHADES - 1, Math.max(0, Math.round(clamped * (BRIGHT_SHADES - 1))));
}
