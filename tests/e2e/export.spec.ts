import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('Phase 3 exports: offscreen PNG >10KB, GIF <8MB, and cancel leaves app usable', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  // Wait for demo photo to load
  await page.waitForFunction(() => {
    const api = (window as unknown as { __livingAscii?: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return Boolean(api && api.toTextAt(0).length > 0);
  });

  // 1. Export PNG via quick Save PNG (offscreen) and assert > 10 KB
  const [pngDownload] = await Promise.all([page.waitForEvent('download'), page.click('#saveBtn')]);
  expect(pngDownload.suggestedFilename()).toMatch(/^ascii-portrait-\d{8}-\d{4}\.png$/);
  const pngPath = await pngDownload.path();
  expect(pngPath).toBeTruthy();
  const pngSize = fs.statSync(pngPath!).size;
  expect(pngSize).toBeGreaterThan(10_000);

  // 2. Open Export Dialog, run a 4s GIF export in Web Worker, assert < 8 MB
  await page.click('#openExportBtn');
  const dlg = page.locator('.export-dialog');
  await expect(dlg).toBeVisible();

  await dlg.locator('[data-fmt="gif"]').click();
  await dlg.locator('#exportGifWidth').selectOption('360');
  await dlg.locator('#exportGifLoop').selectOption('4');

  const [gifDownload] = await Promise.all([
    page.waitForEvent('download'),
    dlg.locator('#exportStartBtn').click(),
  ]);
  expect(gifDownload.suggestedFilename()).toMatch(/^ascii-portrait-\d{8}-\d{4}\.gif$/);
  const gifPath = await gifDownload.path();
  const gifSize = fs.statSync(gifPath!).size;
  expect(gifSize).toBeGreaterThan(5_000);
  expect(gifSize).toBeLessThan(8 * 1024 * 1024);

  // 3. Start a 12s GIF export and Cancel mid-way, confirming app remains usable
  await dlg.locator('#exportGifLoop').selectOption('12');
  await dlg.locator('#exportStartBtn').click();
  await expect(dlg.locator('#exportCancelBtn')).toBeVisible();
  await dlg.locator('#exportCancelBtn').click();
  await expect(page.locator('.toast')).toContainText('Export cancelled');
  await dlg.locator('#exportCloseBtn').click();
  await expect(dlg).toBeHidden();

  // Confirm app is still responsive after cancel (upload works cleanly)
  await page.setInputFiles('#fileInput', path.resolve(process.cwd(), 'public/demo/photo.jpg'));
  await expect(page.locator('#playBtn')).toBeVisible();
});

test('Phase 3 video export completes (WebCodecs or MediaRecorder fallback)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  await page.waitForFunction(() => {
    const api = (window as unknown as { __livingAscii?: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return Boolean(api && api.toTextAt(0).length > 0);
  });

  await page.click('#openExportBtn');
  const dlg = page.locator('.export-dialog');
  await dlg.locator('[data-fmt="video"]').click();
  await dlg.locator('#exportAspect').selectOption('1:1');
  await dlg.locator('#exportVideoLoop').selectOption('4');

  const [videoDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    dlg.locator('#exportStartBtn').click(),
  ]);
  expect(videoDownload.suggestedFilename()).toMatch(/^ascii-portrait-\d{8}-\d{4}\.(mp4|webm)$/);
  const videoPath = await videoDownload.path();
  expect(fs.statSync(videoPath!).size).toBeGreaterThan(10_000);
});
