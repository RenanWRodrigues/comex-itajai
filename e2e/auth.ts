import type { Page } from '@playwright/test';

/**
 * Logs in as `role` with a REAL Auth.js database session.
 * - Local e2e: created directly in the test server's database (/api/dev/login, development only). Uses the page's
 *   request context, so the session cookie lands in the browser context without navigating (navigating there
 *   redirected to a heavy dashboard the next goto would abort).
 * - Deployed smoke (SMOKE_SESSION_TOKEN, `pnpm smoke:session`): the dev login does not exist there, so the cookie of
 *   that read-only viewer session is set directly. Only `viewer` is available this way.
 */
export async function loginAs(page: Page, role: 'admin' | 'viewer'): Promise<void> {
  const token = process.env.SMOKE_SESSION_TOKEN;
  if (token) {
    if (role !== 'viewer') throw new Error('O smoke só tem sessão de leitura (viewer).');
    const base = new URL(process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000');
    const secure = base.protocol === 'https:';
    await page.context().addCookies([
      { name: secure ? '__Secure-authjs.session-token' : 'authjs.session-token', value: token, domain: base.hostname, path: '/', httpOnly: true, secure, sameSite: 'Lax' },
    ]);
    return;
  }
  const res = await page.request.get(`/api/dev/login?role=${role}&next=/api/health`, { maxRedirects: 0 });
  if (res.status() !== 307 && res.status() !== 302) throw new Error(`Login de desenvolvimento falhou: HTTP ${res.status()}`);
}
