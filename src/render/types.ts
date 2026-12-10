export type RampKey = 'classic' | 'smooth' | 'detailed' | 'binary';

export type ThemeKey = 'slate' | 'phosphor' | 'amber' | 'mono' | 'paper';

export type FitMode = 'cover' | 'contain';

export type LoopSeconds = 4 | 6 | 8 | 12;

export interface PreparedSource {
  readonly width: number;
  readonly height: number;
  readonly lum: Float32Array;
  readonly edge: Float32Array;
  readonly meanLum: number;
  readonly stdLum: number;
}

export interface Settings {
  cols: number;
  contrast: number;
  motion: number;
  ramp: RampKey;
  theme: ThemeKey;
  glow: boolean;
  invert: boolean;
  fit: FitMode;
  zoom: number;
  panX: number;
  panY: number;
  loop: boolean;
  loopSeconds: LoopSeconds;
}

export interface RenderParams {
  t: number;
  settings: Settings;
  pointer: { x: number; y: number };
  ripple?: { x: number; y: number; amp: number };
}

export interface Renderer {
  readonly canvas: HTMLCanvasElement;
  setSource(src: PreparedSource): void;
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  render(p: RenderParams): void;
  toText(p: RenderParams): string;
}
