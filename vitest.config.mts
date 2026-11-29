import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Every date rule in this project is defined in São Paulo local time (CLAUDE.md rule 4).
// Setting TZ here makes worker processes inherit it, so tests behave the same on any machine/CI.
const TZ = 'America/Sao_Paulo';
process.env.TZ = TZ;

const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
  // Route handlers import 'server-only' (it throws outside a React Server build); in tests it is a no-op.
  'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    env: { TZ },
    passWithNoTests: true,
    // Vitest's 5 s default is too tight for the first jsdom render of a worker under coverage and a full parallel
    // run (seen on Windows: a trivial render took > 5 s). Heavy suites can still set a larger per-test timeout.
    testTimeout: 15_000,
    // beforeAll hooks that seed a PGlite database (src/db) need more than the 10 s default under a parallel run.
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        '**/testing/**',
        // Fixture recording plans: run by hand against the real APIs (pnpm fixtures:record), never in tests.
        'src/connectors/*/record.ts',
        // Route/page shells are exercised by Playwright, not by unit coverage.
        'src/app/**/{page,layout,loading,error,not-found,template}.tsx',
        // Dev-only catalogue, exercised by e2e (visual + a11y).
        'src/app/%5Fdesign/**',
        'src/app/%5F3d/**',
      ],
      reporter: ['text-summary', 'html', 'lcov'],
      // Targets from docs/TESTING.md — the CI fails below these.
      thresholds: {
        lines: 80,
        branches: 80,
        functions: 80,
        statements: 80,
        'src/domain/**': { lines: 90, branches: 90 },
        'src/connectors/**': { lines: 85, branches: 85 },
        'src/lib/lite3d/**': { lines: 80, branches: 80 },
        'src/lib/http/**': { lines: 90, branches: 90 },
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
          exclude: ['tests/live/**', 'tests/security/bundle.test.ts', 'node_modules/**', 'src/db/**', 'src/jobs/**', 'src/app/api/**'],
        },
      },
      {
        // PGlite tests: each worker boots single-threaded WASM Postgres. Few workers, after the other projects,
        // so they don't starve each other (or the unit tests) of CPU.
        extends: true,
        test: {
          name: 'db',
          environment: 'node',
          include: ['src/db/**/*.test.ts', 'src/jobs/**/*.test.ts', 'src/app/api/**/*.test.ts'],
          maxWorkers: 3,
          // The first test of each worker also builds the migrated PGlite template; under load that alone can take
          // >15 s.
          testTimeout: 60_000,
          // beforeAll/beforeEach that seed the simulation (repos, jobs, API, /api/torre) compete for CPU with the
          // other PGlite workers; alone they take ~5 s, under a full parallel run they crossed 30 s.
          hookTimeout: 120_000,
          sequence: { groupOrder: 1 },
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['tests/setup-dom.ts'],
        },
      },
      {
        // Scans the production client bundle: only via `pnpm test:bundle`, after `pnpm build`.
        extends: true,
        test: {
          name: 'bundle',
          environment: 'node',
          include: ['tests/security/bundle.test.ts'],
        },
      },
      {
        // Hits real external APIs: only via `pnpm test:live` (manual or nightly).
        extends: true,
        test: {
          name: 'live',
          environment: 'node',
          include: ['tests/live/**/*.test.ts'],
          testTimeout: 180_000,
        },
      },
    ],
  },
});
