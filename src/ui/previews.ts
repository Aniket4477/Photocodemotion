import { getDefaultSettings } from '../app/settings';
import { Canvas2DRenderer } from '../render/canvas2d';
import { RAMPS } from '../render/ramps';
import { THEMES } from '../render/themes';
import type { PreparedSource, RampKey, ThemeKey } from '../render/types';

export interface PreviewGalleryCallbacks {
  onSelectTheme: (theme: ThemeKey) => void;
  onSelectRamp: (ramp: RampKey) => void;
}

const RAMP_LABELS: Record<RampKey, string> = {
  classic: 'Classic (10 symbols)',
  smooth: 'Smooth (11 symbols)',
  detailed: 'Detailed (68 symbols)',
  binary: 'Binary (6 symbols)',
};

export function renderMakeItYoursPreviews(
  container: HTMLElement,
  source: PreparedSource,
  callbacks: PreviewGalleryCallbacks,
): void {
  const themeGrid = container.querySelector<HTMLElement>('#themePreviews');
  const rampGrid = container.querySelector<HTMLElement>('#rampPreviews');
  if (!themeGrid || !rampGrid) return;

  const offscreen = document.createElement('canvas');
  const renderer = new Canvas2DRenderer(offscreen);
  renderer.setSource(source);
  renderer.resize(320, 200, 1);

  const base = { ...getDefaultSettings(1280), cols: 72, glow: true };

  themeGrid.replaceChildren();
  for (const themeKey of Object.keys(THEMES) as ThemeKey[]) {
    const theme = THEMES[themeKey];
    renderer.render({
      t: 0,
      settings: { ...base, theme: themeKey },
      pointer: { x: 0, y: 0 },
    });

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'preview-card';
    card.addEventListener('click', () => callbacks.onSelectTheme(themeKey));

    const img = document.createElement('img');
    img.src = offscreen.toDataURL('image/png');
    img.alt = `${theme.label} theme ASCII portrait preview`;
    img.width = 320;
    img.height = 200;
    img.loading = 'lazy';

    const caption = document.createElement('span');
    caption.className = 'preview-label';
    caption.textContent = theme.label;

    card.append(img, caption);
    themeGrid.appendChild(card);
  }

  rampGrid.replaceChildren();
  for (const rampKey of Object.keys(RAMPS) as RampKey[]) {
    renderer.render({
      t: 0,
      settings: { ...base, ramp: rampKey, cols: rampKey === 'detailed' ? 88 : 72 },
      pointer: { x: 0, y: 0 },
    });

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'preview-card';
    card.addEventListener('click', () => callbacks.onSelectRamp(rampKey));

    const img = document.createElement('img');
    img.src = offscreen.toDataURL('image/png');
    img.alt = `${RAMP_LABELS[rampKey]} ASCII portrait preview`;
    img.width = 320;
    img.height = 200;
    img.loading = 'lazy';

    const caption = document.createElement('span');
    caption.className = 'preview-label';
    caption.textContent = RAMP_LABELS[rampKey];

    card.append(img, caption);
    rampGrid.appendChild(card);
  }
}
