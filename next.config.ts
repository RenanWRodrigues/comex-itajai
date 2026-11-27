import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Keep the dev-mode badge out of screenshots (visual baselines run against `next dev`).
  devIndicators: false,
  // CSV uploads go through server actions (prompt 11): up to 10 MB of text, plus some room for the encoding.
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
  // The template download route reads data/templates at runtime: ship those files with the function.
  outputFileTracingIncludes: { '/admin/importar/modelo/[tipo]': ['./data/templates/*.csv'] },
  // PGlite (WASM) must not be bundled by webpack.
  serverExternalPackages: ['@electric-sql/pglite'],
};

export default nextConfig;
