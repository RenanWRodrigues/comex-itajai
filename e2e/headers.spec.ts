import { test, expect } from '@playwright/test';

// Security headers (prompt 20). The e2e server is `next dev`: its CSP omits script-src (dev evaluates code), so the
// nonce-based production policy is covered by src/lib/security/csp.test.ts and by the Lighthouse run on `next start`.

test('cabeçalhos de segurança', async ({ request }) => {
  const r = await request.get('/login');
  expect(r.headers()['content-security-policy']).not.toMatch(/unsafe-eval/);
  expect(r.headers()['x-frame-options'] ?? r.headers()['content-security-policy']).toMatch(/DENY|frame-ancestors 'none'/);
});

test('cabeçalhos fixos em páginas, APIs e redirecionamentos', async ({ request }) => {
  for (const path of ['/login', '/api/health', '/demurrage']) {
    const h = (await request.get(path, { maxRedirects: 0 })).headers();
    expect(h['x-frame-options'], path).toBe('DENY');
    expect(h['x-content-type-options'], path).toBe('nosniff');
    expect(h['strict-transport-security'], path).toMatch(/max-age=\d{8,}/);
    expect(h['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(h['content-security-policy'], path).toContain("frame-ancestors 'none'");
  }
});
