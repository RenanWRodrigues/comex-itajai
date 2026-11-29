import { LoginScreen } from '../LoginScreen';

export const metadata = { title: 'Confira seu e-mail · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

/** Auth.js pages.verifyRequest: the magic link was sent (or silently not, for unknown e-mails). */
export default function VerifyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <LoginScreen searchParams={searchParams} sent />;
}
