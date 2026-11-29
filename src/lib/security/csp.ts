/**
 * Content-Security-Policy of the app (prompt 20). Pure: the middleware passes a fresh nonce per request.
 *
 * Production: scripts only from this origin with the request's nonce ('strict-dynamic' lets Next's own chunks load
 * the rest) — never 'unsafe-eval' nor 'unsafe-inline' for scripts. Styles allow inline (React style attributes and
 * next/font). Images may be data:/blob: (canvas exports). Nothing can frame the app.
 *
 * Development: `next dev` evaluates code with eval (webpack's eval source maps, React Refresh), so a script-src
 * there would either break the dev server or need 'unsafe-eval'. Dev keeps only the directives that do not touch
 * scripts — the e2e header test still sees a CSP without 'unsafe-eval' and with frame-ancestors 'none'.
 */
export function buildCsp({ nonce, dev }: { nonce: string; dev: boolean }): string {
  const common = ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"];
  if (dev) return common.join('; ');
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...common,
    'upgrade-insecure-requests',
  ].join('; ');
}

/** 128 random bits, base64 (the format CSP nonces and Next's nonce parser expect). */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** Headers that never change (next.config.ts `headers()`): every route, documents and assets alike. */
export const STATIC_SECURITY_HEADERS: readonly { key: string; value: string }[] = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  // Browsers ignore HSTS over plain http (localhost); on Vercel (https) it pins https for two years.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];
