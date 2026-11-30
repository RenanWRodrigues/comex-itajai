/**
 * Warms up `next dev` before the workers start. In dev, each route compiles on its first request; with every worker
 * opening /_3d at once right after a code change, that first compile took longer than the 30 s test timeout and the
 * first tests of each worker failed. Requesting each route once, in sequence, moves that cost out of the tests.
 * Retries until the server answers, so it works whichever starts first (web server or global setup).
 */
import type { FullConfig } from '@playwright/test';
import { ADMIN_ROUTES, DASHBOARD_ROUTES, ROUTES, WARM_APIS } from './routes';

// One deadline for every first compile: 8 public routes, 6 dashboards logged in and the APIs they call. In Docker each
// first compile takes several seconds; 180 s stopped being enough once the six dashboards existed (prompt 18).
const DEADLINE_MS = 420_000;

/**
 * Requests `url` until it answers 2xx. `session` gives the current dev-login cookie; on 401/403 it is renewed and the
 * request retried: `next dev` restarts itself when it nears its memory limit ("approaching the used memory
 * threshold"), and with DATABASE_URL=pglite://memory the restart wipes the database, sessions included.
 */
async function warm(url: URL, deadline: number, session?: { cookie: () => string; renew: () => Promise<void> }): Promise<void> {
  let renewals = 0;
  for (;;) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        ...(session ? { headers: { cookie: session.cookie() } } : {}),
      });
      await res.arrayBuffer();
      if (res.ok) return;
      if (session && (res.status === 401 || res.status === 403)) {
        if (++renewals > 3) throw Object.assign(new Error(`HTTP ${res.status} em ${url.pathname} mesmo com login novo`), { fatal: true });
        await session.renew();
        continue;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if ((e as { fatal?: boolean }).fatal) throw e;
      if (Date.now() >= deadline) throw new Error(`Aquecimento de ${url.pathname} falhou: ${(e as Error).message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

async function devLogin(base: string): Promise<string> {
  const login = await fetch(new URL('/api/dev/login?role=admin', base), { redirect: 'manual' });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error(`Login de desenvolvimento sem cookie (HTTP ${login.status})`);
  return cookie;
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  const base = config.projects[0]?.use.baseURL ?? 'http://localhost:3000';
  // A deployed URL (smoke) is a production build: nothing to compile, and the development login does not exist there.
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base)) return;
  const deadline = Date.now() + DEADLINE_MS;
  for (const route of ROUTES) await warm(new URL(route, base), deadline);
  // Admin pages: log in with the dev login (no redirect following, to keep the cookie) and open them, which also
  // prepares the database (migrations + simulated data) before the first test needs it.
  let cookie = await devLogin(base);
  const session = { cookie: () => cookie, renew: async () => void (cookie = await devLogin(base)) };
  for (const route of [...ADMIN_ROUTES, ...DASHBOARD_ROUTES, ...WARM_APIS]) await warm(new URL(route, base), deadline, session);
}
