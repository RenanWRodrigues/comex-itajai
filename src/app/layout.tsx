import type { Metadata } from 'next';
import './globals.css';
import { inter } from './_lib/font';
import { Nav } from './_lib/nav';

export const metadata: Metadata = {
  title: 'Ylumora Comex Itajaí',
  description: 'Torre de controle de comércio exterior marítimo do complexo Itajaí–Navegantes',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
