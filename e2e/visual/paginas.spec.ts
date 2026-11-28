import { test, expect } from '@playwright/test';
import { loginAs } from '../auth';

// /brasil and /porto with ?static=1 (APP_NOW fixed in playwright.config.ts). In CI the database has no Comex Stat
// nor ANTAQ data, so these lock down the empty states and the layout. Baselines only on Linux (pnpm test:visual).
for (const path of ['/brasil', '/porto'] as const) {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`${path} em ${width} px`, async ({ page }) => {
      // Full-page dashboard: navigation + data + a stable screenshot can pass 30 s on a cold `next dev`.
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await loginAs(page, 'viewer');
      await page.goto(`${path}?static=1`, { waitUntil: 'networkidle' });
      await expect(page).toHaveScreenshot(`${path.slice(1)}-${width}.png`, { fullPage: true, maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css', timeout: 20_000 });
    });
  }
}
