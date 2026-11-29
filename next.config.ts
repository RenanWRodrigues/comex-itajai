import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import { STATIC_SECURITY_HEADERS } from './src/lib/security/csp';

const nextConfig: NextConfig = {
  // Keep the dev-mode badge out of screenshots (visual baselines run against `next dev`).
  devIndicators: false,
  // Dev only: keep every compiled route. The default (5 routes, disposed after 60 s idle) made `next dev` recompile
  // pages and APIs over and over with 12 pages + ~15 APIs — e2e waits of 15 s hit 17–40 s recompiles, and each
  // recompile is a memory spike. No effect on `next build`.
  onDemandEntries: { maxInactiveAge: 60 * 60 * 1000, pagesBufferLength: 100 },
  // CSV uploads go through server actions (prompt 11): up to 10 MB of text, plus some room for the encoding.
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
  // The template download route reads data/templates at runtime: ship those files with the function.
  outputFileTracingIncludes: { '/admin/importar/modelo/[tipo]': ['./data/templates/*.csv'] },
  // Security headers that never change (prompt 20); the CSP has a per-request nonce and lives in src/middleware.ts.
  async headers() {
    return [{ source: '/:path*', headers: [...STATIC_SECURITY_HEADERS] }];
  },
  // Inter: font-display 'optional' in the build, 'swap' under `next dev` (why: src/app/_lib/font.ts). One module per
  // bundle, so only one @font-face set is emitted (two definitions share the family name and the last one wins).
  webpack(config, { dev }) {
    if (dev) config.resolve.alias = { ...config.resolve.alias, [resolve('src/app/_lib/font')]: resolve('src/app/_lib/font.dev.ts') };
    return config;
  },
  // PGlite (WASM) must not be bundled by webpack.
  serverExternalPackages: ['@electric-sql/pglite'],
};

export default nextConfig;
