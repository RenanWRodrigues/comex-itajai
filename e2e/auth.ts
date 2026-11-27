import type { Page } from '@playwright/test';

/** Logs in with the development login (provisional until prompt 19: Auth.js). */
export async function loginAs(page: Page, role: 'admin' | 'viewer'): Promise<void> {
  await page.goto(`/api/dev/login?role=${role}&next=/`);
}
