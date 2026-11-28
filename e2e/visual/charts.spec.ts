import { test, expect } from '@playwright/test';

// The 2D chart catalogue of /_design (fixed values, ?static=1). Baselines only on Linux (pnpm test:visual).
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`gráficos 2D em ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // networkidle: hydration done and useWidth has measured, so the charts are at their final size.
    await page.goto('/_design?static=1', { waitUntil: 'networkidle' });
    const charts = page.getByTestId('charts-demo');
    await charts.scrollIntoViewIfNeeded();
    await expect(charts).toHaveScreenshot(`charts-${width}.png`, { maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css', timeout: 15_000 });
  });
}
