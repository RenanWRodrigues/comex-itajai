/**
 * Runs once when a server instance boots (Next.js instrumentation hook). Fails early on an incomplete environment
 * (src/lib/env.ts): the instance refuses to start and the log names each missing variable, instead of the first
 * request failing with a 500. Node runtime only — the middleware (Edge) reads no secrets. Skipped while `next build`
 * prerenders: CI builds without secrets, and on Vercel scripts/vercel-build.ts already validated before building.
 */
export async function register(): Promise<void> {
  // `NEXT_RUNTIME === 'nodejs'` wrapping the import (not an early return): Next inlines NEXT_RUNTIME per bundle, so the
  // Edge bundle drops the import and Zod stays out of the middleware.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    const { assertEnv } = await import('./lib/env');
    assertEnv();
  }
}
