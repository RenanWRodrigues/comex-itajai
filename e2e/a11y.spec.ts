import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Pages are added here as they are built (prompts 15–19).
const PAGES = ['/', '/_design', '/_3d'];

for (const path of PAGES) {
  test(`${path} sem violações sérias de acessibilidade`, async ({ page }) => {
    await page.goto(path);
    const r = await new AxeBuilder({ page }).analyze();
    expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);
  });
}
