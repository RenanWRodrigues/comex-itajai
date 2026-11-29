import { test, expect } from '@playwright/test';
import { loginAs } from '../auth';

// /brasil, /porto, /rotas, /prazos and /demurrage with ?static=1 (APP_NOW fixed in playwright.config.ts). In CI the database has no Comex Stat
// nor ANTAQ data (brasil and porto lock down the empty states); rotas, prazos and demurrage use the fixed simulation. Baselines only on Linux (pnpm test:visual).
for (const path of ['/brasil', '/porto', '/rotas', '/prazos', '/demurrage'] as const) {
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
      // 3D canvases draw after the world map / data arrive: wait until every canvas has painted something.
      await expect
        .poll(
          () =>
            page.locator('[role="img"] canvas').evaluateAll((cs) =>
              cs.every((c) => {
                const d = (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data;
                for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return true;
                return false;
              }),
            ),
          { timeout: 30_000 },
        )
        .toBe(true);
      await expect(page).toHaveScreenshot(`${path.slice(1)}-${width}.png`, { fullPage: true, maxDiffPixelRatio: 0.02, stylePath: 'e2e/visual/screenshot.css', timeout: 20_000 });
    });
  }
}
