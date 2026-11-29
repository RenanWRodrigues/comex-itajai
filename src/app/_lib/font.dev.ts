import { Inter } from 'next/font/google';

/** Inter for `next dev` only ('swap'); production uses ./font.ts ('optional'). See the comment there. */
export const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display: 'swap',
});
