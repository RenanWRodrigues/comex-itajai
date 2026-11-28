import { test, expect } from '@playwright/test';

test('globo renderiza pixels no centro e fundo nas bordas', async ({ page }) => {
  await page.goto('/_3d?static=1');
  const canvas = page.locator('[data-testid="globe"] canvas');
  await expect(canvas).toBeVisible();
  // The raster is drawn after hydration and the map load: wait for the centre pixel.
  await expect
    .poll(() =>
      canvas.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data[3]),
    )
    .toBeGreaterThan(0);
  const px = await canvas.evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!;
    const w = c.width,
      h = c.height;
    return {
      center: Array.from(ctx.getImageData(w / 2, h / 2, 1, 1).data),
      corner: Array.from(ctx.getImageData(2, 2, 1, 1).data),
    };
  });
  expect(px.center[3]).toBeGreaterThan(0);
  expect(px.corner[3]).toBe(0);
});

test('3D estático bate com o snapshot', async ({ page }) => {
  // Wait for the world map to be painted before comparing.
  const world = page.waitForResponse((r) => r.url().endsWith('/world/countries-110m.json'));
  await page.goto('/_3d?static=1');
  await world;
  await page.waitForTimeout(500);
  await expect(page.getByTestId('globe')).toHaveScreenshot('globe.png', { maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css' });
  await expect(page.getByTestId('bars3d')).toHaveScreenshot('bars3d.png', { maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css' });
  await expect(page.getByTestId('surface3d')).toHaveScreenshot('surface3d.png', { maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css' });
});

test('frame médio do globo abaixo de 25 ms', async ({ page }) => {
  await page.goto('/_3d');
  // Let the loop run ~2 s so the rolling average covers real rotating frames.
  await expect.poll(() => page.evaluate(() => window.__lite3dStats?.frames ?? 0), { timeout: 15_000 }).toBeGreaterThan(60);
  const avg = await page.evaluate(() => window.__lite3dStats?.avgFrameMs ?? 0);
  expect(avg).toBeGreaterThan(0);
  expect(avg).toBeLessThan(25);
});
