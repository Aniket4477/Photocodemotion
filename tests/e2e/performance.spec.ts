import { expect, test } from '@playwright/test';

test('Phase 4 renderers: text matches between WebGL2 & Canvas2D, context loss falls back cleanly, 190 cols fast', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });

  // 1. Check Canvas 2D glyph atlas speed & output
  await page.goto('/?paused=1&renderer=canvas2d');
  await page.waitForFunction(() => {
    const api = (window as unknown as { __livingAscii?: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return Boolean(api && api.toTextAt(0).length > 0);
  });

  const canvas2dText = await page.evaluate(() => {
    const api = (window as unknown as { __livingAscii: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return api.toTextAt(0);
  });

  // Measure Canvas 2D fallback frame render time at 190 columns
  await page.locator('#colsRange').fill('190');
  await page.locator('#colsRange').dispatchEvent('input');
  const avgCanvas2dMs = await page.evaluate(() => {
    const api = (window as unknown as { __livingAscii: { renderAt: (t: number) => void } })
      .__livingAscii;
    // Warm up glyph atlas & tone LUT once
    api.renderAt(0);
    const t0 = performance.now();
    for (let i = 1; i <= 20; i++) {
      api.renderAt(i * 0.016);
    }
    return (performance.now() - t0) / 20;
  });
  expect(avgCanvas2dMs).toBeLessThan(33.3);

  // 2. Check default renderer (WebGL2 when available) text parity, 60fps speed, & fallback
  await page.goto('/?paused=1');
  await page.waitForFunction(() => {
    const api = (window as unknown as { __livingAscii?: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return Boolean(api && api.toTextAt(0).length > 0);
  });

  const defaultText = await page.evaluate(() => {
    const api = (window as unknown as { __livingAscii: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return api.toTextAt(0);
  });
  expect(defaultText).toBe(canvas2dText);

  await page.locator('#colsRange').fill('190');
  await page.locator('#colsRange').dispatchEvent('input');
  const avgDefaultMs = await page.evaluate(() => {
    const api = (window as unknown as { __livingAscii: { renderAt: (t: number) => void } })
      .__livingAscii;
    api.renderAt(0);
    const t0 = performance.now();
    for (let i = 1; i <= 20; i++) {
      api.renderAt(i * 0.016);
    }
    return (performance.now() - t0) / 20;
  });
  expect(avgDefaultMs).toBeLessThan(16.6);

  // Test context loss fallback switches to canvas2d without reload and keeps rendering
  await page.evaluate(() => {
    const api = (
      window as unknown as {
        __livingAscii: {
          simulateContextLoss: () => void;
          getRendererKind: () => string;
          renderAt: (t: number) => void;
        };
      }
    ).__livingAscii;
    api.simulateContextLoss();
    api.renderAt(0.5);
  });

  const kindAfterFallback = await page.evaluate(() =>
    (
      window as unknown as { __livingAscii: { getRendererKind: () => string } }
    ).__livingAscii.getRendererKind(),
  );
  expect(kindAfterFallback).toBe('canvas2d');
});
