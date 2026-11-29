import { LoginScreen, type SearchParams } from './LoginScreen';

export const metadata = { title: 'Entrar · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return <LoginScreen searchParams={searchParams} sent={false} />;
}
