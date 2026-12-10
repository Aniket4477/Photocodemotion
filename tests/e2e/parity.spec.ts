import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

let refServer: http.Server;
let refBaseUrl = '';

test.beforeAll(async () => {
  const refDir = path.resolve(process.cwd(), 'reference');
  refServer = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/' || reqPath === '/index.html') {
      const html = fs.readFileSync(path.join(refDir, 'index.html'), 'utf-8').replace(
        '})();',
        `
      window.__dumpRefAtZero = () => {
        state.playing = false;
        state.time = 0;
        state.mouseX = 0;
        state.mouseY = 0;
        state.targetMouseX = 0;
        state.targetMouseY = 0;
        state.rippleAmp = 0;
        if (!state.hudHidden) toggleHud();
        renderFrame(performance.now());
        return lastAsciiText;
      };
    })();`,
      );
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (reqPath === '/photo-data.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(fs.readFileSync(path.join(refDir, 'photo-data.js')));
      return;
    }

    if (reqPath === '/photo.jpg') {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(fs.readFileSync(path.join(refDir, 'photo.jpg')));
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => {
    refServer.listen(0, '127.0.0.1', () => {
      const addr = refServer.address();
      if (addr && typeof addr === 'object') {
        refBaseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => refServer.close(() => resolve()));
});

test('Phase 1 golden text and visual parity at t=0 (1280x720, 132 cols)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });

  // 1. Capture reference ASCII text and screenshot at t=0
  await page.goto(refBaseUrl);
  await page.waitForFunction(() => {
    const fn = (window as unknown as { __dumpRefAtZero?: () => string }).__dumpRefAtZero;
    if (!fn) return false;
    return fn().length > 0;
  });
  const refText = await page.evaluate(() =>
    (window as unknown as { __dumpRefAtZero: () => string }).__dumpRefAtZero(),
  );
  const refBlocks = await page.evaluate(() => {
    const c = document.getElementById('asciiCanvas') as HTMLCanvasElement;
    const { data } = c.getContext('2d')!.getImageData(0, 0, 1280, 720);
    // Exact 40x40 block averages (32x18 grid) compare visual luminance without subpixel aliasing
    const out: number[] = [];
    for (let by = 0; by < 18; by++) {
      for (let bx = 0; bx < 32; bx++) {
        let sum = 0;
        for (let y = 0; y < 40; y++) {
          for (let x = 0; x < 40; x++) {
            sum += data[((by * 40 + y) * 1280 + (bx * 40 + x)) * 4] ?? 0;
          }
        }
        out.push(sum / 1600);
      }
    }
    return out;
  });

  // 2. Capture ported Vite app ASCII text and perceptual block luminance at t=0
  await page.goto('/?paused=1&renderer=canvas2d');
  await page.waitForFunction(() => {
    const api = (window as unknown as { __livingAscii?: { toTextAt: (t: number) => string } })
      .__livingAscii;
    return Boolean(api && api.toTextAt(0).length > 0);
  });

  await page.keyboard.press('h');
  const newText = await page.evaluate(() => {
    const api = (
      window as unknown as {
        __livingAscii: { renderAt: (t: number) => void; toTextAt: (t: number) => string };
      }
    ).__livingAscii;
    api.renderAt(0);
    return api.toTextAt(0);
  });
  await page.waitForTimeout(300);
  const newBlocks = await page.evaluate(() => {
    const c = document.getElementById('asciiCanvas') as HTMLCanvasElement;
    const { data } = c.getContext('2d')!.getImageData(0, 0, 1280, 720);
    const out: number[] = [];
    for (let by = 0; by < 18; by++) {
      for (let bx = 0; bx < 32; bx++) {
        let sum = 0;
        for (let y = 0; y < 40; y++) {
          for (let x = 0; x < 40; x++) {
            sum += data[((by * 40 + y) * 1280 + (bx * 40 + x)) * 4] ?? 0;
          }
        }
        out.push(sum / 1600);
      }
    }
    return out;
  });

  // Compare characters (Golden Test: >= 99% match)
  expect(newText.length).toBeGreaterThan(1000);
  expect(newText.length).toBe(refText.length);
  let matches = 0;
  for (let i = 0; i < refText.length; i++) {
    if (refText[i] === newText[i]) matches++;
  }
  const matchRatio = matches / refText.length;
  expect(matchRatio).toBeGreaterThanOrEqual(0.99);

  // Compare 40x40 block luminance (Visual Parity Test)
  expect(newBlocks.length).toBe(refBlocks.length);
  let totalDiff = 0;
  for (let i = 0; i < refBlocks.length; i++) {
    totalDiff += Math.abs((refBlocks[i] ?? 0) - (newBlocks[i] ?? 0));
  }
  const meanDiff = totalDiff / refBlocks.length;
  expect(meanDiff).toBeLessThan(6);
});

test('Phase 1 Space key fix and error toast on HEIC upload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  const playBtn = page.locator('#playBtn');
  await expect(playBtn).toHaveText('Pause');

  // Focusing Glow button and pressing Space should toggle Glow, NOT Play/Pause (Fix #1)
  const glowBtn = page.locator('#glowBtn');
  await glowBtn.focus();
  await page.keyboard.press('Space');
  await expect(playBtn).toHaveText('Pause');

  // Focusing canvas and pressing Space toggles Play/Pause
  await page.locator('#asciiCanvas').focus();
  await page.keyboard.press('Space');
  await expect(playBtn).toHaveText('Play');

  // Uploading a .heic file shows friendly toast (Fix #5)
  await page.setInputFiles('#fileInput', {
    name: 'portrait.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('fake-heic'),
  });
  await expect(page.locator('.toast')).toContainText('HEIC/HEIF');
});
