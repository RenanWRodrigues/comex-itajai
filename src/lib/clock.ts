/**
 * "Now" of the application. Outside production, `APP_NOW` (an ISO instant) freezes the clock so e2e and visual tests
 * see the same periods as the simulation seeded for that day (playwright.config.ts sets it). Production always uses
 * the real clock: a stray variable can never shift the dashboards there.
 */
export function appNow(env: Record<string, string | undefined> = process.env): Date {
  const fixed = env.NODE_ENV !== 'production' ? env.APP_NOW : undefined;
  if (fixed) {
    const d = new Date(fixed);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}
