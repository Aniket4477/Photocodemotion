import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

interface VercelConfig {
  headers: Array<{
    source: string;
    headers: Array<{ key: string; value: string }>;
  }>;
}

test('Security: vercel.json CSP works with zero violations and spoofed file uploads are rejected', async ({
  page,
}) => {
  test.setTimeout(45_000);

  const vercel = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf-8'),
  ) as VercelConfig;
  const globalHeaders = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? [];

  // Strip upgrade-insecure-requests on local http://127.0.0.1 preview while keeping full CSP intact
  const cspHeader = globalHeaders.find((h) => h.key === 'Content-Security-Policy')!.value;
  const localCsp = cspHeader.replace(/;\s*upgrade-insecure-requests/i, '');

  const cspViolations: string[] = [];
  const consoleErrors: string[] = [];

  await page.route('http://127.0.0.1:4173/**', async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    for (const h of globalHeaders) {
      headers[h.key.toLowerCase()] = h.key === 'Content-Security-Policy' ? localCsp : h.value;
    }
    await route.fulfill({ response, headers });
  });

  await page.addInitScript(() => {
    (window as unknown as { __cspViolations: string[] }).__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
        `${e.violatedDirective}:${e.blockedURI}`,
      );
    });
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  // Wait for demo image and previews to render under strict CSP
  await expect(page.locator('#themePreviews img')).toHaveCount(5);
  await expect(page.locator('#rampPreviews img')).toHaveCount(4);

  // Attempt spoofed HTML payload disguised as a .jpg file
  await page.setInputFiles('#fileInput', {
    name: 'evil.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('<!doctype html><script>alert(1)</script>'),
  });
  await expect(page.locator('.toast')).toContainText('File contents do not match');

  // Upload a valid photo and verify GIF worker runs cleanly under CSP worker-src 'self' blob:
  await page.setInputFiles('#fileInput', path.resolve(process.cwd(), 'public/demo/photo.jpg'));
  await page.click('#openExportBtn');
  const dlg = page.locator('.export-dialog');
  await dlg.locator('[data-fmt="gif"]').click();
  await dlg.locator('#exportGifWidth').selectOption('360');
  await dlg.locator('#exportGifLoop').selectOption('4');

  const [gifDownload] = await Promise.all([
    page.waitForEvent('download'),
    dlg.locator('#exportStartBtn').click(),
  ]);
  expect(gifDownload.suggestedFilename()).toMatch(/\.gif$/);

  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
  );
  cspViolations.push(...violations);

  expect(cspViolations).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
