import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ylumora Comex Itajaí',
  description: 'Torre de controle de comércio exterior marítimo do complexo Itajaí–Navegantes',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
