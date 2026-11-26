import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Every date rule in this project is defined in São Paulo local time (CLAUDE.md rule 4).
// Setting TZ here makes worker processes inherit it, so tests behave the same on any machine/CI.
const TZ = 'America/Sao_Paulo';
process.env.TZ = TZ;

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    env: { TZ },
    passWithNoTests: true,
    // Vitest's 5 s default is too tight for the first jsdom render of a worker under coverage and a full parallel
    // run (seen on Windows: a trivial render took > 5 s). Heavy suites can still set a larger per-test timeout.
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        '**/testing/**',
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
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
          exclude: ['tests/live/**', 'node_modules/**'],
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
