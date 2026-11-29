// Lighthouse CI (prompt 20): run through `pnpm test:perf` (scripts/lhci.mjs), which builds, prepares a throwaway
// database with a session (LHCI_COOKIE) and starts `next start` on LHCI_PORT. Budgets: Performance ≥ 85 (desktop),
// LCP < 2.5 s, CLS < 0.05; the page JS (< 250 KB gzip) is checked by scripts/lhci.mjs from the same reports.
const port = process.env.LHCI_PORT ?? '3100';
const base = `http://localhost:${port}`;

/** Main pages: the control tower, the public-data pages and the operational ones. */
const PAGES = ['/', '/brasil', '/porto', '/rotas', '/prazos', '/demurrage', '/fontes', '/login'];

module.exports = {
  ci: {
    collect: {
      url: PAGES.map((p) => `${base}${p}`),
      numberOfRuns: 1,
      settings: {
        preset: 'desktop',
        // The session of the throwaway database (never a real one).
        extraHeaders: JSON.stringify({ Cookie: `authjs.session-token=${process.env.LHCI_COOKIE ?? ''}` }),
        // Chromium of Playwright (no extra browser download); headless, no sandbox inside containers.
        chromeFlags: '--headless=new --no-sandbox --disable-dev-shm-usage',
        // The page must not be redirected to /login (that would measure the wrong page).
        disableStorageReset: true,
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.85 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.05 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};
