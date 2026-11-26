import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ROUTES } from './routes';

for (const path of ROUTES) {
  test(`${path} sem violações sérias de acessibilidade`, async ({ page }) => {
    // ?static=1 freezes the 3D loops: axe runs on the main thread, and three spinning canvases starved it into
    // timeouts under a parallel run. The DOM being checked (names, roles, contrast) is the same.
    await page.goto(`${path}?static=1`);
    const r = await new AxeBuilder({ page }).analyze();
    expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
  });
}
