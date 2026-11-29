import { Inter } from 'next/font/google';

/**
 * Inter for the production build: font-display 'optional' (prompt 20). The font is preloaded and normally arrives
 * before the first paint; when it does not, the page keeps the metric-adjusted fallback for that view instead of
 * swapping later. With 'swap', any text close to a line break re-wrapped when Inter arrived and pushed the page down
 * (CLS 0.389 on /rotas in Lighthouse: the "exemplo" badge of the lede jumped lines).
 * `next dev` uses ./font.dev.ts instead (webpack alias in next.config.ts): there CSS is injected by JavaScript, the
 * font always misses the 'optional' window and dev — and the visual baselines, taken on `next dev` — would never
 * show Inter.
 */
export const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display: 'optional',
});
