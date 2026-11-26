/**
 * Warms up `next dev` before the workers start. In dev, each route compiles on its first request; with every worker
 * opening /_3d at once right after a code change, that first compile took longer than the 30 s test timeout and the
 * first tests of each worker failed. Requesting each route once, in sequence, moves that cost out of the tests.
 * Retries until the server answers, so it works whichever starts first (web server or global setup).
 */
import type { FullConfig } from '@playwright/test';
import { ROUTES } from './routes';

const DEADLINE_MS = 180_000;

async function warm(url: URL, deadline: number): Promise<void> {
  for (;;) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
      await res.arrayBuffer();
      if (res.ok) return;
      throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (Date.now() >= deadline) throw new Error(`Aquecimento de ${url.pathname} falhou: ${(e as Error).message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  const base = config.projects[0]?.use.baseURL ?? 'http://localhost:3000';
  const deadline = Date.now() + DEADLINE_MS;
  for (const route of ROUTES) await warm(new URL(route, base), deadline);
}
