import { expect, test } from '@playwright/test';
import path from 'node:path';

test('desktop shell: upload fixture, previews, presets, auto, pan/zoom, same-origin only', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const externalUrls: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('request', (req) => {
    const url = req.url();
    if (
      !url.startsWith('http://127.0.0.1:4173') &&
      !url.startsWith('data:') &&
      !url.startsWith('blob:')
    ) {
      externalUrls.push(url);
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Wait for demo image and generated previews
  await expect(page.locator('#themePreviews img')).toHaveCount(5);
  await expect(page.locator('#rampPreviews img')).toHaveCount(4);

  // Upload fixture photo
  await page.setInputFiles('#fileInput', path.resolve(process.cwd(), 'public/demo/photo.jpg'));
  await expect(page.locator('#heroCta')).toHaveClass(/dismissed/);

  // Assert canvas has >5% non-background pixels (works for both WebGL2 and Canvas2D)
  const nonBgRatio = await page.evaluate(() => {
    const c = document.getElementById('asciiCanvas') as HTMLCanvasElement;
    const tmp = document.createElement('canvas');
    tmp.width = c.width;
    tmp.height = c.height;
    const ctx = tmp.getContext('2d')!;
    ctx.drawImage(c, 0, 0);
    const { data } = ctx.getImageData(0, 0, tmp.width, tmp.height);
    let nonBg = 0;
    const total = c.width * c.height;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      if (Math.abs(r - 4) + Math.abs(g - 5) + Math.abs(b - 14) > 12) {
        nonBg++;
      }
    }
    return nonBg / total;
  });
  expect(nonBgRatio).toBeGreaterThan(0.05);

  // Test presets, theme, auto, fit & zoom
  await page.selectOption('#presetSelect', 'retro');
  await expect(page.locator('#themeSelect')).toHaveValue('phosphor');

  await page.click('#autoBtn');
  await expect(page.locator('.toast')).toContainText('Auto-tuned');

  await page.selectOption('#fitSelect', 'contain');
  await page.locator('#zoomRange').fill('2');
  await page.locator('#zoomRange').dispatchEvent('input');
  await page.click('#resetFrameBtn');
  await expect(page.locator('#zoomRange')).toHaveValue('1');
  await expect(page.locator('#fitSelect')).toHaveValue('cover');

  expect(consoleErrors).toEqual([]);
  expect(externalUrls).toEqual([]);
});

test('mobile layout at 390x844 uses contain fit, shows all desktop controls including Export, and honors reduced motion', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();

  await page.goto('/');

  // Reduced motion starts paused
  await expect(page.locator('#playBtn')).toHaveText('Play');

  // Portrait mobile defaults to contain fit so the whole face fits cleanly without horizontal crop
  await expect(page.locator('#fitSelect')).toHaveValue('contain');

  // Mobile panel starts open with all Windows controls (including Export, Save PNG, Copy Text, Preset, Theme)
  const hud = page.locator('#hud');
  await expect(hud).not.toHaveClass(/collapsed/);
  await expect(page.locator('#openExportBtn')).toBeVisible();
  await expect(page.locator('#saveBtn')).toBeVisible();
  await expect(page.locator('#copyBtn')).toBeVisible();
  await expect(page.locator('#presetSelect')).toBeVisible();
  await expect(page.locator('#contrastRange')).toBeVisible();

  // Touch target size >= 44px on handle and quick buttons
  const handleBox = await page.locator('#sheetToggleBtn').boundingBox();
  expect(handleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const exportBox = await page.locator('#openExportBtn').boundingBox();
  expect(exportBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // Collapsing the panel hides hud-body and expanding restores it
  await page.click('#sheetToggleBtn');
  await expect(hud).toHaveClass(/collapsed/);
  await page.click('#sheetToggleBtn');
  await expect(hud).not.toHaveClass(/collapsed/);

  await context.close();
});

test('Space key only toggles play when focus is on body or canvas, and HEIC shows friendly toast', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  const playBtn = page.locator('#playBtn');
  await expect(playBtn).toHaveText('Pause');

  await page.locator('#glowBtn').focus();
  await page.keyboard.press('Space');
  await expect(playBtn).toHaveText('Pause');

  await page.locator('#asciiCanvas').focus();
  await page.keyboard.press('Space');
  await expect(playBtn).toHaveText('Play');

  await page.setInputFiles('#fileInput', {
    name: 'portrait.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('fake-heic'),
  });
  await expect(page.locator('.toast')).toContainText('HEIC/HEIF');
});
