import { defineConfig, devices } from '@playwright/test';

const PORT = 3000;
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  // Compiles each route once before the workers start (see e2e/global-setup.ts).
  globalSetup: './e2e/global-setup.ts',
  snapshotPathTemplate: 'e2e/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}',
  fullyParallel: true,
  // The e2e server is `next dev` (on-demand compile, PGlite in WASM): with three dashboards an /api/* answer can take
  // over 5 s under parallel load. A longer wait does not hide failures — an element that never shows still fails.
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Two workers locally too: Playwright's default (half the cores, 4 on an 8-core laptop) swamps the single `next dev`
  // and 16 tests timed out at 30 s on Windows; with 2 the same tests pass. Override with --workers when needed.
  workers: 2,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : [['list']],
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'on-first-retry',
    // Deployed smoke: Vercel Deployment Protection lets automation through with this header (project secret).
    ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? { extraHTTPHeaders: { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET } } : {}),
  },
  projects: [
    { name: 'chromium', testIgnore: [/visual\//, /\.smoke\.spec\.ts$/], use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testIgnore: [/visual\//, /\.smoke\.spec\.ts$/], use: { ...devices['Pixel 7'] } },
    // Post-deploy smoke against PLAYWRIGHT_BASE_URL (`pnpm test:smoke`, .github/workflows/deploy-smoke.yml).
    { name: 'smoke', testMatch: /\.smoke\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    {
      // Screenshot comparisons. Baselines must be generated on Linux (CI or the Playwright
      // Docker image): font rendering differs on Windows/macOS and would always mismatch.
      name: 'visual',
      testMatch: /visual\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // Without PLAYWRIGHT_BASE_URL, start the app ourselves (reused locally if already running).
  ...(process.env.PLAYWRIGHT_BASE_URL
    ? {}
    : {
        webServer: {
          command: 'pnpm dev',
          url: baseURL,
          // Fresh in-memory database per run: migrated and seeded by src/db/app.ts on first use.
          // APP_NOW fixes the app clock to the seed's day: dashboards (and their screenshots) are the same on any date.
          env: { DATABASE_URL: 'pglite://memory', APP_NOW: '2026-11-24T12:00:00-03:00', ALLOWED_EMAIL_DOMAINS: 'empresa.com.br' },
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      }),
});
